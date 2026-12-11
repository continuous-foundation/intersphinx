import { InventoryError } from './errors.js';
import { parseInventory, type InventoryContents, type ParseOptions } from './inventory.js';

/** What {@link fetchInventory} needs of a response: the parts every `fetch` answers with. */
export interface FetchResponseLike {
  ok: boolean;
  status: number;
  statusText?: string;
  headers?: { get(name: string): string | null };
  body?: ReadableStream<Uint8Array> | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/**
 * A `fetch`: the platform's global one, or a host's own (with its rate limits, caching or replay).
 * Only a URL and, optionally, headers and a signal are passed.
 */
export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<FetchResponseLike>;

export interface FetchOptions extends ParseOptions {
  /** The `fetch` to use (default: the global `fetch`). */
  fetch?: FetchLike;
  /** Headers to send (an `Accept`, a `User-Agent`). */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** The most bytes the file may be (default 20 MiB). */
  maxBytes?: number;
}

export const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;
export const DEFAULT_INV_NAME = 'objects.inv';

/**
 * The URL of a documentation site's inventory: `<url>/objects.inv`, or the URL itself when it
 * already names a `.inv` file.
 */
export function inventoryUrl(url: string, invName = DEFAULT_INV_NAME): string {
  const base = url.replace(/\/+$/, '');
  return base.endsWith('.inv') ? base : `${base}/${invName}`;
}

async function readCapped(response: FetchResponseLike, maxBytes: number): Promise<Uint8Array> {
  const tooLarge = (size: string) =>
    new InventoryError('too-large', `Inventory is too large (${size}, over ${maxBytes} bytes)`);
  const length = Number(response.headers?.get('content-length'));
  if (length > maxBytes) throw tooLarge(`${length} bytes`);
  const reader = response.body?.getReader?.();
  if (!reader) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw tooLarge(`${bytes.length} bytes`);
    return bytes;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge('more');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/**
 * Fetches and reads a documentation site's inventory (`<url>/objects.inv`, or `url` when it names
 * a `.inv` file). Pass `fetch` to send the request through your own network layer. Throws an
 * {@link InventoryError}: `http` (with its `status`) when the server doesn't answer with a
 * success, `too-large`, or any error {@link parseInventory} throws.
 */
export async function fetchInventory(
  url: string,
  options: FetchOptions = {},
): Promise<InventoryContents> {
  const fetcher = options.fetch ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetcher) throw new Error('No `fetch` is available: pass one as the `fetch` option');
  const file = inventoryUrl(url);
  const response = await fetcher(file, {
    ...(options.headers ? { headers: options.headers } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (!response.ok) {
    await response.body?.cancel?.().catch(() => undefined);
    throw new InventoryError(
      'http',
      `Error fetching inventory from "${file}": ${response.status} ${response.statusText ?? ''}`.trim(),
      response.status,
    );
  }
  const bytes = await readCapped(response, options.maxBytes ?? DEFAULT_MAX_BYTES);
  return parseInventory(bytes, options);
}
