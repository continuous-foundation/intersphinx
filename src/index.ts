export { Inventory, type LoadOptions } from './intersphinx.js';
export { Domains } from './types.js';
export {
  DEFAULT_MAX_INFLATED_BYTES,
  inventoryText,
  parseInventory,
  resolveEntry,
  writeInventory,
  type InventoryContents,
  type InventoryEntry,
  type ParseOptions,
} from './inventory.js';
export {
  DEFAULT_INV_NAME,
  DEFAULT_MAX_BYTES,
  fetchInventory,
  inventoryUrl,
  type FetchLike,
  type FetchOptions,
  type FetchResponseLike,
} from './fetch.js';
export { InventoryError, type InventoryErrorCode } from './errors.js';
