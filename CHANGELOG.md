# intersphinx

## 2.0.0

### Major Changes

- 17971a8: The library now runs anywhere JavaScript does (Node, Bun, Deno, browsers) and has one runtime dependency, `fflate`. Inventories are read and written as bytes with `parseInventory` and `writeInventory`, `fetchInventory` and `Inventory.load` take any `fetch`, and the written file ends every header line in `\n`, leaves out entries with an empty name, and writes an empty `# Version:` when there is none.

  Breaking changes:

  - `Inventory.write()` returns the file's bytes instead of writing a path: `fs.writeFileSync(path, inv.write())`.
  - `Inventory.load()` of a local path needs a `readFile` option: `inv.load({ readFile: fs.promises.readFile })`. URLs load with the global `fetch`, or `inv.load({ fetch })`.
  - `node-fetch`, `chalk`, `commander`, `js-yaml` and `myst-cli-utils` are no longer dependencies (the command line tool bundles what it needs), and Node 18 or later is required for the global `fetch`.
  - Errors are `InventoryError`s with a `code` (`header`, `version`, `zlib`, `too-large`, `http`); a body that inflates past 50 MiB (`maxInflatedBytes`) or a download over 20 MiB (`maxBytes`) is refused.

## 1.1.0

### Minor Changes

- 3a93ee4: Upgraded tooling to use Bun as the package manager and test runner.

### Patch Changes

- 2ab7172: Expand the `$` uri anchor shorthand with the object name verbatim (case-preserved), matching Sphinx semantics. Previously the expansion was lowercased and whitespace-replaced, which broke links to any case-distinct targets (e.g. `re.Match` vs `re.match` in the CPython inventory, and capitalized glossary terms like `#term-Match`).

## 0.0.8

### Patch Changes

- 65224cc: Update README and documentation

## 0.0.7

### Patch Changes

- Updated dependencies [0e38fe7b]
  - myst-cli-utils@0.0.9

## 0.0.6

### Patch Changes

- Updated dependencies [4e1abca3]
- Updated dependencies [11ff02b4]
  - myst-cli-utils@0.0.8

## 0.0.5

### Patch Changes

- 8cb44548: Move isUrl utility to myst-cli-utils
- Updated dependencies [8cb44548]
  - myst-cli-utils@0.0.7

## 0.0.4

### Patch Changes

- 184ad9f9: Move to https://github.com/executablebooks/mystjs
- Updated dependencies [184ad9f9]
  - myst-cli-utils@0.0.6

## 0.0.3

### Patch Changes

- c9889c0: Improve path manipulation for online intersphinx references
- Updated dependencies [9c2be36]
  - myst-cli-utils@0.0.5

## 0.0.2

### Patch Changes

- 9b1fa05: Add write functionality
- 9b1fa05: Add a simple CLI for intersphinx to search objects.inv on websites
