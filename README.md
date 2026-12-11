# intersphinx

[![intersphinx on npm](https://img.shields.io/npm/v/intersphinx.svg)](https://www.npmjs.com/package/intersphinx)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/continuous-foundation/intersphinx/blob/main/LICENSE)
[![CI](https://github.com/continuous-foundation/intersphinx/workflows/CI/badge.svg)](https://github.com/continuous-foundation/intersphinx/actions)

Read and write Sphinx `objects.inv` inventories in Node, Bun, Deno or the browser, or from the
command line. The library's one dependency is [fflate](https://github.com/101arrowz/fflate) (for
zlib); it never touches the file system and fetches through any `fetch` you give it.

To use from the command line, use the `-g` to create a global install.

```
npm install -g intersphinx
```

## From the command line

Commands available:

`parse`: download or unpack a local file into a json or yaml file.

```bash
intersphinx parse https://docs.python.org/3.7 output.yml
```

`list`: list the contents of an objects.inv

```bash
intersphinx list https://docs.python.org/3.7 --summary
intersphinx list https://docs.python.org/3.7 --domain std
intersphinx list https://docs.python.org/3.7 --domain std:doc --includes abc
intersphinx list https://docs.python.org/3.7 --domain std:doc --includes abc --limit 5
```

## Reading an inventory

```typescript
import { parseInventory, fetchInventory } from 'intersphinx';

// From bytes you already have (a cache, a file, your own HTTP client):
const { project, version, entries } = parseInventory(bytes);
// entries: [{ name: 're.Match', type: 'py:class', location: 'library/re.html#re.Match', priority: 1 }, ...]

// Or fetched, with the global fetch or your own (rate limits, caching, a proxy):
const contents = await fetchInventory('https://docs.python.org/3', { fetch: myFetch });
```

As read, a location ending in `$` has the name in its place (verbatim, as Sphinx means it), a
leading `/` is dropped, and a display of `-` is no display. Lines that aren't entries, or whose type
isn't `domain:role`, are skipped, as Sphinx skips them. Files written by Sphinx and by older versions
of this package and mystmd both read.

Errors are `InventoryError`s with a `code`: `header`, `version` (not version 2), `zlib` (bad or
truncated), `too-large` (over `maxBytes` fetched or `maxInflatedBytes` inflated: 20 MiB and 50 MiB by
default, so a zip bomb stops early) or `http` (with the `status`).

With the `Inventory` class:

```typescript
import { Inventory } from 'intersphinx';

const inv = new Inventory({ id: 'python', path: 'https://docs.python.org/3.7' });
await inv.load(); // or inv.load({ fetch: myFetch })

const entry = inv.getEntry({ name: 'zipapp-specifying-the-interpreter' });
// {
//   location: https://docs.python.org/3.7/library/zipapp.html#specifying-the-interpreter,
//   display: 'Specifying the Interpreter'
// }

// A local file, in Node:
const local = new Inventory({ path: './objects.inv' });
await local.load({ readFile: fs.promises.readFile });
// Or from bytes:
const fromBytes = Inventory.fromBytes(bytes, { path: 'https://docs.python.org/3.7' });
```

## Writing an inventory

```typescript
import { Inventory, Domains, writeInventory } from 'intersphinx';

const inv = new Inventory({ project: 'Python', version: '3.7' });
inv.setEntry({
  type: Domains.stdLabel,
  name: 'zipapp-specifying-the-interpreter',
  location: 'library/zipapp.html#specifying-the-interpreter',
  display: 'Specifying the Interpreter',
});
fs.writeFileSync('objects.inv', inv.write()); // write() returns the file's bytes

// Or from a list of entries:
const bytes = writeInventory({ project: 'Python', version: '3.7', entries });
```

Every line ends in `\n`. Whitespace in a name folds to one space, a location's spaces become `%20`,
a display is kept on one line, and no display is `-`. An entry repeated by type and name is written
once (the last), and an entry with an empty name is left out, since Sphinx can't read it. A missing
version is an empty `# Version:`. `inventoryText` gives the header and the uncompressed body as text.

## Upgrading from 1.x

- `inv.write(path)` is now `fs.writeFileSync(path, inv.write())`.
- `inv.load()` of a local path is now `inv.load({ readFile: fs.promises.readFile })`; URLs still
  load with `inv.load()` (the global `fetch`, Node 18 or later) or `inv.load({ fetch })`.
- Errors thrown while reading are `InventoryError`s, and very large inventories are refused (raise
  `maxBytes` and `maxInflatedBytes` if you need to).

## Development

This project uses [Bun](https://bun.sh) as its package manager and test runner.

```bash
# Install dependencies
bun install

# Build the library and CLI
bun run build

# Typecheck the library (with no Node types) and the CLI
bun run typecheck

# Run the test suite (powered by `bun test`)
bun test

# Lint and check formatting
bun run lint
bun run lint:format
```

---

As of v1.0.0 this package is [ESM only](https://gist.github.com/sindresorhus/a39789f98801d908bbc7ff3ecc99d99c).

---

<p style="text-align: center; color: #aaa; padding-top: 50px">
  Made with love by
  <a href="https://continuous.foundation" target="_blank" style="color: #aaa">
    Continuous Science Foundation <img src="https://cdn.curvenote.com/static/site/csf/icon.svg" style="height: 1em" />
  </a>
</p>
