import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { startFiles, withPreloads } from '../tools/preload.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('index.html lists every file the app starts with (npm run preload)', async () => {
  const page = await read('index.html');
  assert.equal(page, await withPreloads(page));
  assert.ok((await startFiles()).size > 30);
});

test('every file that is named somewhere really exists', async () => {
  const page = await read('index.html');
  const { icons } = JSON.parse(await read('manifest.webmanifest'));
  const named = [...[...page.matchAll(/(?:href|src)="([\w./-]+)"/g)].map((m) => m[1]), ...icons.map((i) => i.src)];
  assert.ok(named.length > 40);
  for (const path of named) assert.ok((await stat(new URL(`../${path}`, import.meta.url))).isFile(), path);
});

test('nothing on the page points outside, and paths work inside a folder', async () => {
  const page = await read('index.html');
  assert.doesNotMatch(page, /(?:href|src)="(?:https?:)?\//);
  const files = (await readdir(new URL('../js', import.meta.url), { recursive: true })).filter((f) => f.endsWith('.js'));
  for (const f of files) assert.doesNotMatch(await read(`js/${f}`), /(?:from|import\()\s*'(?:\/|https?:)/, f);
});
