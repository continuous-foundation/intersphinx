import { Unzlib, zlibSync } from 'fflate';
import { InventoryError } from './errors.js';

/** Input is fed to the inflater in slices this size, so the output cap is checked as it grows. */
const SLICE = 8 * 1024;

/**
 * Inflates a zlib stream, refusing to produce more than `maxBytes`. Synchronous and dependency-free
 * beyond `fflate`, so it runs the same in Node, Bun, Deno and browsers.
 */
export function inflate(data: Uint8Array, maxBytes: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let ended = false;
  const inflater = new Unzlib((chunk, final) => {
    total += chunk.length;
    if (total > maxBytes) {
      throw new InventoryError('too-large', `Inventory body inflates to over ${maxBytes} bytes`);
    }
    chunks.push(chunk);
    if (final) ended = true;
  });
  try {
    if (data.length === 0) inflater.push(data, true);
    for (let at = 0; at < data.length; at += SLICE) {
      inflater.push(data.subarray(at, at + SLICE), at + SLICE >= data.length);
    }
  } catch (error) {
    if (error instanceof InventoryError) throw error;
    throw new InventoryError(
      'zlib',
      `Inventory body is not valid zlib: ${(error as Error).message}`,
    );
  }
  if (!ended) throw new InventoryError('zlib', 'Inventory body is truncated');
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Compresses bytes as a zlib stream (level 9, as `zlib.compress` in Sphinx). */
export function deflate(data: Uint8Array): Uint8Array {
  return zlibSync(data, { level: 9 });
}
