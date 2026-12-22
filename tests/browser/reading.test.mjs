// Draws the sample receipts and screenshots, then reads them in a real browser.
// To look closer at one: node tests/browser/reading.test.mjs invoice-table --show
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { serve } from '../../tools/serve.mjs';
import { drawSamples } from './samples.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const only = process.argv.slice(2).find((a) => !a.startsWith('--'));
const show = process.argv.includes('--show');
const save = process.env.SAVE;

const server = await serve(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const files = await drawSamples(browser, only);
if (save) {
  await mkdir(save, { recursive: true });
  for (const f of files) await writeFile(`${save}/${f.name}.${f.type.split('/')[1]}`, f.bytes);
}

const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
await page.goto(`${url}lib/LICENSES.txt`);

const context = {
  today: '2026-12-22',
  products: [
    ['151', '151 Booster Bundle'],
    ['Prismatic Evolutions', 'Prismatic Evolutions Booster Bundle'],
    ['Ascended Heroes', 'Ascended Heroes Booster Bundle'],
  ].map(([set, name], i) => ({ id: `p${i}`, set, name, type: 'booster-bundle', packs: 6 })),
  channels: [
    { id: 'ebay', name: 'eBay' },
    { id: 'facebook', name: 'Facebook' },
    { id: 'vending', name: 'Vending machine' },
    { id: 'site', name: 'My site' },
  ],
  suppliers: [],
};

let failed = 0;
for (const f of files) {
  const started = Date.now();
  const got = await page.evaluate(
    async ({ url, data, type, name, context }) => {
      const { readFile } = await import(`${url}js/read/index.js`);
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      return readFile(new File([bytes], name, { type }), { context });
    },
    { url, data: f.bytes.toString('base64'), type: f.type, name: f.name, context },
  );
  const wrong = [];
  if (got.kind !== f.kind) wrong.push(`kind: ${got.kind}`);
  for (const [key, want] of Object.entries(f.want)) {
    if (key === 'items') {
      const mine = got.items.map((i) => [i.product.name, i.qty, i.total]);
      if (JSON.stringify(mine) !== JSON.stringify(want)) wrong.push(`items: ${JSON.stringify(mine)}`);
    } else if (typeof want === 'number' ? Math.abs((got[key] ?? NaN) - want) > 0.005 || got[key] === null : got[key] !== want) {
      wrong.push(`${key}: ${JSON.stringify(got[key])} instead of ${JSON.stringify(want)}`);
    }
  }
  if (wrong.length) failed++;
  console.log(`${wrong.length ? 'WRONG' : 'ok   '} ${f.name} (${((Date.now() - started) / 1000).toFixed(1)}s)${wrong.map((w) => `\n        ${w}`).join('')}`);
  if (show || wrong.length) console.log(got.lines.map((l) => `        | ${l.replaceAll('\t', '  \u21e5  ')}`).join('\n'));
}
await browser.close();
server.close();
console.log(failed ? `${failed} of ${files.length} need work` : `All ${files.length} samples were read correctly`);
process.exit(failed ? 1 : 0);
