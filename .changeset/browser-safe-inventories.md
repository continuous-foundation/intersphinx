---
'intersphinx': major
---

The library now runs anywhere JavaScript does (Node, Bun, Deno, browsers) and has one runtime dependency, `fflate`. Inventories are read and written as bytes with `parseInventory` and `writeInventory`, `fetchInventory` and `Inventory.load` take any `fetch`, and the written file ends every header line in `\n`, leaves out entries with an empty name, and writes an empty `# Version:` when there is none.

Breaking changes:

- `Inventory.write()` returns the file's bytes instead of writing a path: `fs.writeFileSync(path, inv.write())`.
- `Inventory.load()` of a local path needs a `readFile` option: `inv.load({ readFile: fs.promises.readFile })`. URLs load with the global `fetch`, or `inv.load({ fetch })`.
- `node-fetch`, `chalk`, `commander`, `js-yaml` and `myst-cli-utils` are no longer dependencies (the command line tool bundles what it needs), and Node 18 or later is required for the global `fetch`.
- Errors are `InventoryError`s with a `code` (`header`, `version`, `zlib`, `too-large`, `http`); a body that inflates past 50 MiB (`maxInflatedBytes`) or a download over 20 MiB (`maxBytes`) is refused.
