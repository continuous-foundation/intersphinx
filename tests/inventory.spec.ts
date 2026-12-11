import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  Domains,
  Inventory,
  InventoryError,
  fetchInventory,
  inventoryText,
  inventoryUrl,
  parseInventory,
  writeInventory,
  type FetchLike,
  type InventoryContents,
} from '../src/index.js';

const FIXTURES = path.join(import.meta.dir, 'fixtures');
const bytesOf = (name: string) => new Uint8Array(readFileSync(path.join(FIXTURES, name)));
const jsonOf = (name: string) => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8'));

/**
 * Real inventories, each with the entries a separate Python reader (Sphinx's regex and rules)
 * finds in it (`<name>.json`):
 *
 *   python-sample      Python's docs (3.15): its header and a sample of its lines
 *   sphinx-attrs       attrs's docs, as Sphinx writes them
 *   sphinx-packaging   the Python Packaging User Guide, with no version
 *   mystmd-guide       mystmd's guide, written by mystmd (`\r\n` after the header, `undefined`)
 */
const READ = ['python-sample', 'sphinx-attrs', 'sphinx-packaging', 'mystmd-guide'];

/** An inventory's bytes: the header lines given, then `body` compressed with Node's zlib. */
function inv(body: string, header?: string[]) {
  const head = (
    header ?? [
      '# Sphinx inventory version 2',
      '# Project: Python',
      '# Version: 3.13',
      '# The remainder of this file is compressed using zlib.',
    ]
  ).join('\n');
  return new Uint8Array(Buffer.concat([Buffer.from(`${head}\n`), deflateSync(Buffer.from(body))]));
}

const errorCode = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as InventoryError).code;
  }
  return 'no error';
};

describe('reading real inventories', () => {
  for (const name of READ) {
    test(`${name}: every entry Sphinx's reader finds`, () => {
      expect(parseInventory(bytesOf(`${name}.inv`))).toEqual(jsonOf(`${name}.json`));
    });

    test(`${name}: parse → write → parse is the same`, () => {
      const first = parseInventory(bytesOf(`${name}.inv`));
      const again = parseInventory(writeInventory(first));
      expect(again.project).toBe(first.project);
      expect(again.version).toBe(first.version);
      // Written once per type and name, the last kept (Sphinx itself keeps the first py:module).
      const unique = new Map(first.entries.map((e) => [`${e.type} ${e.name}`, e]));
      expect(again.entries.length).toBe(unique.size);
      for (const entry of again.entries) {
        expect(entry).toEqual({
          ...unique.get(`${entry.type} ${entry.name}`)!,
          priority: entry.priority,
        });
      }
    });
  }

  test('Python: `$` is the name verbatim, so re.Match and re.match differ', () => {
    const { project, version, entries } = parseInventory(bytesOf('python-sample.inv'));
    expect([project, version]).toEqual(['Python', '3.15']);
    expect(entries.find((e) => e.name === 're.Match')).toMatchObject({
      type: 'py:class',
      location: 'library/re.html#re.Match',
    });
    expect(entries.find((e) => e.name === 're.match')).toMatchObject({
      type: 'py:function',
      location: 'library/re.html#re.match',
    });
  });

  test('mystmd: `\\r\\n` after the header, and `undefined` read as written', () => {
    const contents = parseInventory(bytesOf('mystmd-guide.inv'));
    expect(contents.project).toBe('MyST Markdown Guide');
    expect(contents.version).toBe('undefined');
    expect(contents.entries.length).toBeGreaterThan(500);
  });
});

describe('writing', () => {
  const site = jsonOf('curvenote-site.json') as InventoryContents;

  test('the text is mystmd’s, with `\\n` lines, an empty version and the home page named', () => {
    const { header, body } = inventoryText(site);
    expect(header + body).toBe(readFileSync(path.join(FIXTURES, 'curvenote-site.txt'), 'utf8'));
  });

  test('the bytes are the expected file’s, byte for byte', () => {
    expect(writeInventory(site)).toEqual(bytesOf('curvenote-site.inv'));
  });

  test('the body is plain zlib, read by Node’s inflate', () => {
    const bytes = writeInventory(site);
    const text = new TextDecoder().decode(bytes);
    const headerEnd = text.indexOf('zlib.\n') + 'zlib.\n'.length;
    expect(inflateSync(bytes.subarray(headerEnd)).toString('utf8')).toBe(inventoryText(site).body);
    expect(parseInventory(bytes)).toEqual({
      project: 'Site Indexes',
      version: '',
      entries: site.entries.map((e) => ({ ...e, priority: -1 })),
    });
  });

  test('one line per entry: spaces folded, a repeat kept once (the last), `-` for no display', () => {
    const { header, body } = inventoryText({
      project: 'My\nBook',
      version: '2',
      entries: [
        { name: 'intro', type: 'std:doc', location: '/intro', display: 'Intro' },
        { name: 'fig-1', type: 'std:label', location: 'intro#fig-1', display: 'Figure 1:\nA cap' },
        { name: 'fig-1', type: 'std:label', location: 'methods#fig-1' },
        { name: 'a b', type: 'std:term', location: 'my page#a', priority: 1 },
      ],
    });
    expect(header).toBe(
      '# Sphinx inventory version 2\n# Project: My Book\n# Version: 2\n# The remainder of this file is compressed using zlib.\n',
    );
    expect(body).toBe(
      'intro std:doc -1 intro Intro\nfig-1 std:label -1 methods#fig-1 -\na b std:term 1 my%20page#a -\n',
    );
  });

  test('no version is an empty `# Version:`, never `undefined`', () => {
    expect(inventoryText({ entries: [] }).header).toContain('# Project: \n# Version: \n');
  });

  test('an entry with no name is left out: Sphinx can’t read it', () => {
    const { body } = inventoryText({
      entries: [
        { name: '', type: 'std:doc', location: '', display: 'Home' },
        { name: ' \n', type: 'std:doc', location: 'x' },
        { name: 'index', type: 'std:doc', location: '', display: 'Home' },
      ],
    });
    expect(body).toBe('index std:doc -1  Home\n');
    expect(
      parseInventory(
        writeInventory({ entries: [{ name: 'index', type: 'std:doc', location: '' }] }),
      ).entries,
    ).toEqual([{ name: 'index', type: 'std:doc', location: '', priority: -1 }]);
  });
});

describe('errors', () => {
  test('a header that isn’t a Sphinx inventory, or is cut short', () => {
    expect(
      errorCode(() => parseInventory(new TextEncoder().encode('<!DOCTYPE html>\n\n\n\n'))),
    ).toBe('header');
    expect(
      errorCode(() => parseInventory(new TextEncoder().encode('# Sphinx inventory version 2\n'))),
    ).toBe('header');
    expect(errorCode(() => parseInventory(new Uint8Array()))).toBe('header');
  });

  test('version 1 isn’t read', () => {
    const v1 = new TextEncoder().encode(
      '# Sphinx inventory version 1\n# Project: a\n# Version: 1\na mod a.html\n',
    );
    expect(errorCode(() => parseInventory(v1))).toBe('version');
  });

  test('a header whose last line doesn’t say zlib', () => {
    expect(
      errorCode(() =>
        parseInventory(
          inv('a py:function 1 a.html -', [
            '# Sphinx inventory version 2',
            '# Project: a',
            '# Version: 1',
            '# plain text',
          ]),
        ),
      ),
    ).toBe('header');
  });

  test('a truncated or corrupt zlib body', () => {
    const whole = bytesOf('sphinx-attrs.inv');
    expect(errorCode(() => parseInventory(whole.subarray(0, whole.length - 200)))).toBe('zlib');
    const header = new TextEncoder().encode(
      '# Sphinx inventory version 2\n# Project: a\n# Version: 1\n# zlib\n',
    );
    expect(errorCode(() => parseInventory(new Uint8Array([...header, 1, 2, 3, 4, 5])))).toBe(
      'zlib',
    );
    expect(errorCode(() => parseInventory(header))).toBe('zlib');
  });

  test('a body that inflates past the limit (a zip bomb) stops early', () => {
    const bomb = inv(`x std:label -1 x ${'y'.repeat(30_000_000)}\n`);
    expect(bomb.length).toBeLessThan(100_000);
    expect(errorCode(() => parseInventory(bomb, { maxInflatedBytes: 1024 * 1024 }))).toBe(
      'too-large',
    );
    expect(parseInventory(bomb).entries.length).toBe(1);
  });

  test('lines that aren’t entries, or whose type isn’t domain:role, are skipped', () => {
    const { entries } = parseInventory(
      inv('not a line\nmod module 0 a.html -\nok py:module 0 a.html#$ -\n'),
    );
    expect(entries).toEqual([
      { name: 'ok', type: 'py:module', location: 'a.html#ok', priority: 0 },
    ]);
  });
});

/** A fake `fetch` over a map of URLs to bodies, recording what it was asked. */
function fakeFetch(
  files: Record<string, Uint8Array | string>,
  headers: Record<string, string> = {},
) {
  const asked: { url: string; headers?: Record<string, string> }[] = [];
  const fetch: FetchLike = async (url, init) => {
    asked.push({ url, ...(init?.headers ? { headers: init.headers } : {}) });
    const body = files[url];
    return body === undefined
      ? new Response('nope', { status: 404, statusText: 'Not Found' })
      : new Response(body, { headers });
  };
  return { fetch, asked };
}

describe('fetching', () => {
  const attrs = bytesOf('sphinx-attrs.inv');

  test('inventoryUrl: objects.inv under the site, or the .inv named', () => {
    expect(inventoryUrl('https://a.org/docs/')).toBe('https://a.org/docs/objects.inv');
    expect(inventoryUrl('https://a.org/docs/custom.inv')).toBe('https://a.org/docs/custom.inv');
  });

  test('through the fetch passed in, with its headers', async () => {
    const { fetch, asked } = fakeFetch({ 'https://www.attrs.org/en/stable/objects.inv': attrs });
    const contents = await fetchInventory('https://www.attrs.org/en/stable', {
      fetch,
      headers: { 'User-Agent': 'test' },
    });
    expect(contents).toEqual(jsonOf('sphinx-attrs.json'));
    expect(asked).toEqual([
      { url: 'https://www.attrs.org/en/stable/objects.inv', headers: { 'User-Agent': 'test' } },
    ]);
  });

  test('an answer that isn’t a success is an http error with its status', async () => {
    const { fetch } = fakeFetch({});
    const error = await fetchInventory('https://a.org', { fetch }).catch((e) => e);
    expect(error).toBeInstanceOf(InventoryError);
    expect([error.code, error.status]).toEqual(['http', 404]);
  });

  test('a file over maxBytes is refused, by its length or as it streams', async () => {
    const big = fakeFetch(
      { 'https://a.org/objects.inv': attrs },
      { 'content-length': String(attrs.length) },
    );
    expect(
      (await fetchInventory('https://a.org', { fetch: big.fetch, maxBytes: 100 }).catch((e) => e))
        .code,
    ).toBe('too-large');
    const streamed = fakeFetch({ 'https://a.org/objects.inv': attrs });
    expect(
      (
        await fetchInventory('https://a.org', { fetch: streamed.fetch, maxBytes: 100 }).catch(
          (e) => e,
        )
      ).code,
    ).toBe('too-large');
  });

  test('a response with no body stream is read whole', async () => {
    const fetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => attrs.slice().buffer,
    });
    expect((await fetchInventory('https://a.org', { fetch })).entries.length).toBe(180);
  });
});

describe('Inventory', () => {
  test('path manipulation: a custom inv file, trailing slashes', () => {
    const custom = new Inventory({ path: 'https://docs.python.org/3.7/something.inv' });
    expect([custom.path, custom.invName]).toEqual(['https://docs.python.org/3.7', 'something.inv']);
    const slash = new Inventory({ path: 'https://docs.python.org/3.7/' });
    expect([slash.path, slash.invName]).toEqual(['https://docs.python.org/3.7', 'objects.inv']);
  });

  test('load() fetches through the fetch passed in', async () => {
    const { fetch, asked } = fakeFetch({
      'https://docs.python.org/3/objects.inv': bytesOf('python-sample.inv'),
    });
    const inv = new Inventory({ id: 'python', path: 'https://docs.python.org/3' });
    await inv.load({ fetch });
    await inv.load({ fetch });
    expect(asked.length).toBe(1);
    expect(inv._loaded).toBe(true);
    expect([inv.project, inv.version]).toEqual(['Python', '3.15']);
    expect(inv.getEntry({ name: 're.Match' })).toEqual({
      type: 'py:class',
      location: 'https://docs.python.org/3/library/re.html#re.Match',
      display: undefined,
    });
  });

  test('load() of a local path reads it with readFile, and asks for one otherwise', async () => {
    const inv = new Inventory({ path: '/cache/attrs.inv' });
    await expect(inv.load()).rejects.toThrow('readFile');
    await inv.load({
      readFile: async (p) =>
        p === '/cache/attrs.inv' ? bytesOf('sphinx-attrs.inv') : new Uint8Array(),
    });
    expect(inv.numEntries).toBe(
      new Set(
        jsonOf('sphinx-attrs.json').entries.map(
          (e: { type: string; name: string }) => `${e.type} ${e.name}`,
        ),
      ).size,
    );
  });

  test('the first of two py:module entries is kept (Sphinx 1.1’s duplicate)', () => {
    const modules = Inventory.fromBytes(
      inv('mod py:module 0 first.html -\nmod py:module 0 second.html -\n'),
      { path: 'https://a.org' },
    );
    expect(modules.getEntry({ name: 'mod' })?.location).toBe('https://a.org/first.html');
  });

  test('write() round trips, with setEntry’s `$` and `-`', () => {
    const inv = new Inventory({ project: 'Python', version: '3.7' });
    inv.setEntry({
      type: Domains.stdLabel,
      name: 'zipapp-interp',
      location: '/library/zipapp.html#$',
      display: 'Specifying the Interpreter',
    });
    inv.setEntry({
      type: Domains.pyFunction,
      name: 're.match',
      location: 'library/re.html#$',
      display: '-',
    });
    const back = Inventory.fromBytes(inv.write(), { path: 'https://docs.python.org/3.7' });
    expect([back.project, back.version, back.numEntries]).toEqual(['Python', '3.7', 2]);
    expect(back.data).toEqual(inv.data);
    expect(back.getEntry({ name: 'zipapp-interp' })?.location).toBe(
      'https://docs.python.org/3.7/library/zipapp.html#zipapp-interp',
    );
  });
});
