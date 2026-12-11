import { InventoryError } from './errors.js';
import { deflate, inflate } from './zlib.js';

/** One object in an inventory: `name domain:role priority location display`. */
export interface InventoryEntry {
  /** The object's name (`os.path.join`, `tutorial/index`). */
  name: string;
  /** Its domain and role, as `domain:role` (`py:function`, `std:doc`, `std:label`). */
  type: string;
  /**
   * Relative to the documentation's root. When read, `$` at the end is expanded to the name and a
   * leading `/` is dropped.
   */
  location: string;
  /** The name to show, when it differs from `name` (`-` in the file). */
  display?: string;
  /** Sphinx's search priority; written as `-1` (hidden from search) when not given. */
  priority?: number;
}

/** What an `objects.inv` holds: its header's project and version, and its entries in order. */
export interface InventoryContents {
  project: string;
  version: string;
  entries: InventoryEntry[];
}

export interface ParseOptions {
  /** The most bytes the zlib body may inflate to (default 50 MiB). */
  maxInflatedBytes?: number;
}

export const DEFAULT_MAX_INFLATED_BYTES = 50 * 1024 * 1024;

const ENTRY = /^(.+?)\s+(\S+)\s+(-?\d+)\s+?(\S*)\s+(.*)$/;

/**
 * Reads an `objects.inv` (Sphinx inventory version 2): four header lines, then a zlib body with one
 * entry per line. Reads files written by Sphinx and by older versions of this package and mystmd
 * (whose last header line ends in `\r\n`). Throws an {@link InventoryError} for a bad header, a
 * version other than 2, a bad or truncated body, or a body that inflates past the limit.
 */
export function parseInventory(bytes: Uint8Array, options: ParseOptions = {}): InventoryContents {
  const decoder = new TextDecoder();
  const lines: string[] = [];
  let at = 0;
  for (let i = 0; i < 4; i++) {
    const end = bytes.indexOf(0x0a, at);
    if (end < 0) throw new InventoryError('header', 'Inventory header is incomplete');
    lines.push(decoder.decode(bytes.subarray(at, end)).replace(/\r$/, ''));
    at = end + 1;
  }
  const [first, projectLine, versionLine, zlibLine] = lines as [string, string, string, string];
  const version = /^# Sphinx inventory version (\S+)/.exec(first)?.[1];
  if (!version) throw new InventoryError('header', 'Not a Sphinx inventory');
  if (version !== '2') {
    throw new InventoryError('version', `Can only read version 2 inventories, not ${version}`);
  }
  if (!zlibLine.includes('zlib')) {
    throw new InventoryError('header', 'Last line of the header must say the body is zlib');
  }
  const body = decoder.decode(
    inflate(bytes.subarray(at), options.maxInflatedBytes ?? DEFAULT_MAX_INFLATED_BYTES),
  );
  const entries: InventoryEntry[] = [];
  for (const line of body.split('\n')) {
    const match = ENTRY.exec(line.trimEnd());
    if (!match) continue;
    const [, name, type, priority, rawLocation, display] = match as unknown as string[];
    // Sphinx skips a type that isn't `domain:role`.
    if (!type!.includes(':')) continue;
    entries.push(
      resolveEntry({
        name: name!,
        type: type!,
        location: rawLocation!,
        display,
        priority: Number(priority),
      }),
    );
  }
  return {
    project: projectLine.replace(/^# Project:/, '').trim(),
    version: versionLine.replace(/^# Version:/, '').trim(),
    entries,
  };
}

/**
 * An entry as Sphinx means it: a location ending in `$` has the name in its place (verbatim, case
 * kept: `re.match` and `re.Match` are different anchors), a leading `/` is dropped, and a display
 * of `-` (or none) is no display.
 */
export function resolveEntry(entry: InventoryEntry): InventoryEntry {
  let location = entry.location;
  if (location.endsWith('$')) location = location.slice(0, -1) + entry.name;
  location = location.replace(/^\//, '');
  const display = entry.display?.trim();
  return {
    name: entry.name,
    type: entry.type,
    location,
    ...(display && display !== '-' ? { display } : {}),
    ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
  };
}

/** Whitespace as one space: an entry is one line, its fields separated by spaces. */
const oneLine = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
/** A display as one line, its other spaces kept (a no-break space stays one). */
const displayLine = (text: string | undefined) => (text ?? '').replace(/[\r\n]+/g, ' ').trim();

/**
 * An `objects.inv`'s two parts as text: the header (four lines, each ending in `\n`) and the body to
 * compress, one entry per line, each ending in `\n`. Entries repeated by type and name keep the
 * last one's location and display, in the first one's place. An entry whose name is empty is left
 * out: Sphinx can't read it.
 */
export function inventoryText(contents: {
  project?: string;
  version?: string;
  entries: Iterable<InventoryEntry>;
}): { header: string; body: string } {
  const byType = new Map<string, Map<string, InventoryEntry>>();
  for (const entry of contents.entries) {
    const name = oneLine(entry.name);
    const type = oneLine(entry.type);
    if (!name || !type) continue;
    let names = byType.get(type);
    if (!names) byType.set(type, (names = new Map()));
    names.set(name, entry);
  }
  let body = '';
  for (const [type, names] of byType) {
    for (const [name, entry] of names) {
      const location = entry.location.replace(/^\//, '').replace(/\s/g, '%20');
      const priority = Number.isInteger(entry.priority) ? entry.priority : -1;
      body += `${name} ${type} ${priority} ${location} ${displayLine(entry.display) || '-'}\n`;
    }
  }
  const header = [
    '# Sphinx inventory version 2',
    `# Project: ${oneLine(contents.project)}`,
    `# Version: ${oneLine(contents.version)}`,
    '# The remainder of this file is compressed using zlib.',
    '',
  ].join('\n');
  return { header, body };
}

/**
 * An `objects.inv`'s bytes: the header from {@link inventoryText}, then its body compressed with
 * zlib. See there for how entries are written.
 */
export function writeInventory(contents: {
  project?: string;
  version?: string;
  entries: Iterable<InventoryEntry>;
}): Uint8Array {
  const { header, body } = inventoryText(contents);
  const encoder = new TextEncoder();
  const head = encoder.encode(header);
  const compressed = deflate(encoder.encode(body));
  const out = new Uint8Array(head.length + compressed.length);
  out.set(head, 0);
  out.set(compressed, head.length);
  return out;
}
