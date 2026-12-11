import { DEFAULT_INV_NAME, fetchInventory, type FetchOptions } from './fetch.js';
import {
  parseInventory,
  resolveEntry,
  writeInventory,
  type InventoryContents,
  type InventoryEntry,
  type ParseOptions,
} from './inventory.js';
import type { Domains } from './types.js';

type Entry = { type: string; location: string; display?: string };
type InventoryItem = { location: string; display?: string };
type InventoryData = Record<string, Record<string, InventoryItem>>;

export interface LoadOptions extends FetchOptions {
  /**
   * Reads a local inventory's bytes, for an inventory whose `path` isn't a URL (in Node,
   * `fs.promises.readFile`). The library itself never touches the file system.
   */
  readFile?: (path: string) => Promise<Uint8Array>;
}

function isUrl(path: string): boolean {
  try {
    const url = new URL(path);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export class Inventory {
  path?: string;

  /**
   * Place to look for the inv file, by default it is "objects.inv"
   */
  invName = DEFAULT_INV_NAME;
  id?: string;
  project?: string;
  version?: string;

  data: InventoryData;

  constructor(opts?: {
    id?: string;
    path?: string;
    invName?: string;
    project?: string;
    version?: string;
  }) {
    if (opts?.id) this.id = opts.id;
    if (opts?.project) this.project = opts.project;
    if (opts?.version) this.version = opts.version;
    if (opts?.path && isUrl(opts.path)) {
      this.path = opts.path.replace(/\/$/, ''); // Remove any trailing slash
      if (this.path.endsWith('.inv') && !opts.invName) {
        // If the URL includes ".inv" use it, but do not include it in the path
        const parts = this.path.split('/');
        this.invName = parts.pop() as string;
        this.path = parts.join('/');
      } else {
        this.invName = opts.invName || DEFAULT_INV_NAME;
      }
    } else if (opts?.path) {
      this.path = opts.path; // Local path
    }
    this.data = {};
  }

  /** An inventory read from an `objects.inv`'s bytes. */
  static fromBytes(
    bytes: Uint8Array,
    opts?: ConstructorParameters<typeof Inventory>[0] & ParseOptions,
  ): Inventory {
    const inv = new Inventory(opts);
    inv.loadBytes(bytes, opts);
    return inv;
  }

  /**
   * The inventory as an `objects.inv`'s bytes (Sphinx inventory version 2).
   * See https://github.com/sphinx-doc/sphinx/blob/5e9550c78e3421dd7dcab037021d996841178f67/sphinx/util/inventory.py#L154
   */
  write(): Uint8Array {
    return writeInventory({
      project: this.project,
      version: this.version,
      entries: this.entries(),
    });
  }

  /** Every entry, by type and then name, with locations relative to the inventory's root. */
  entries(): InventoryEntry[] {
    return Object.entries(this.data).flatMap(([type, names]) =>
      Object.entries(names).map(([name, { location, display }]) => ({
        name,
        type,
        location,
        ...(display ? { display } : {}),
      })),
    );
  }

  _loaded = false;

  /**
   * Loads the inventory from its `path`: fetched when it is a URL (with `opts.fetch`, or the
   * global `fetch`), read with `opts.readFile` when it is a local path.
   */
  async load(opts: LoadOptions = {}) {
    if (this._loaded) return;
    if (!this.path) {
      throw new Error('Inventory path must be specified to load an object');
    }
    if (isUrl(this.path)) {
      this.loadContents(await fetchInventory(`${this.path}/${this.invName}`, opts));
      return;
    }
    if (!opts.readFile) {
      throw new Error(
        `Reading the local inventory "${this.path}" needs a \`readFile\` option (in Node, fs.promises.readFile)`,
      );
    }
    this.loadBytes(await opts.readFile(this.path), opts);
  }

  /** Loads the inventory from an `objects.inv`'s bytes. */
  loadBytes(bytes: Uint8Array, opts?: ParseOptions) {
    this.loadContents(parseInventory(bytes, opts));
  }

  private loadContents(contents: InventoryContents) {
    this.project = contents.project;
    this.version = contents.version;
    for (const entry of contents.entries) {
      if (entry.type === 'py:module' && this.getEntry(entry)) {
        // due to a bug in 1.1 and below,
        // two inventory entries are created
        // for Python modules, and the first
        // one is correct
        continue;
      }
      this.setEntry(entry);
    }
    this._loaded = true;
  }

  setEntry(entry: { type: Domains | string; name: string; location: string; display?: string }) {
    if (!this.data[entry.type]) this.data[entry.type] = {};
    // TODO: strip off the base URL if that is put in
    const { location, display } = resolveEntry(entry);
    this.data[entry.type]![entry.name] = { location, display };
  }

  getEntry(opts: { type?: string; name: string }): Entry | undefined {
    if (!opts.type) {
      // Search through all types, and return the first match to the reference
      const type = Object.keys(this.data).find((t) => !!this.data[t]![opts.name]);
      if (!type) return undefined;
      return this.getEntry({ type, name: opts.name });
    }
    const entry = this.data[opts.type]?.[opts.name];
    if (!entry) return undefined;
    return { type: opts.type, location: `${this.path}/${entry.location}`, display: entry.display };
  }

  get numEntries() {
    return Object.keys(this.data).reduce((a, b) => a + Object.keys(this.data[b]!).length, 0);
  }
}
