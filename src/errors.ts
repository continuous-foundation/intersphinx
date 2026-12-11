/** Why an inventory could not be read or fetched. */
export type InventoryErrorCode =
  /** The header is missing a line, or isn't a Sphinx inventory. */
  | 'header'
  /** A Sphinx inventory, but not version 2. */
  | 'version'
  /** The body isn't valid zlib, or is truncated. */
  | 'zlib'
  /** The file or its inflated body is over the size allowed. */
  | 'too-large'
  /** The server answered with something other than a success. */
  | 'http';

export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  /** The HTTP status, for `http` errors. */
  readonly status?: number;

  constructor(code: InventoryErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'InventoryError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}
