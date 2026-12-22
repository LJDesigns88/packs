// Opening Packs without internet, on a very slow connection, and after the site was updated.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './app.mjs';

const site = fileURLToPath(new URL('../../', import.meta.url));

/** The site under another name, because offline mode is off on plain localhost. `net` can be 'on', 'off' or 'slow'. */
async function online(t) {
  const root = await mkdtemp(join(tmpdir(), 'packs-'));
  await cp(site, root, { recursive: true, filter: (path) => !/node_modules|[/\\]\.git|[/\\]tests|test-output/.test(path.slice(site.length - 1)) });
  const packs = await launch({ root, host: 'packs.localhost' });
  const net = { now: 'on' };
  const [answer] = packs.server.listeners('request');
  packs.server.removeAllListeners('request');
  packs.server.on('request', (req, res) => {
    if (net.now === 'off') return req.socket.destroy();
    setTimeout(answer, net.now === 'slow' ? 8000 : 0, req, res);
  });
  const change = async (file, from, to) => {
    const text = await readFile(join(root, file), 'utf8');
    assert.ok(text.includes(from), `${file} has ${from}`);
    await writeFile(join(root, file), text.replace(from, to));
  };
  t.after(async () => {
    await packs.stop();
    await rm(root, { recursive: true });
  });
  return { packs, net, change };
}
const ready = (app) => app.page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

async function order(app) {
  await app.page.keyboard.press('n');
  await app.sheet.waitFor();
  await app.line(0, '151 Booster Bundle', 10, 500);
  await app.type('Bought from', 'Card Supply Co');
  await app.press('Save order');
  await app.closed();
}

describe('without internet', { concurrency: 3 }, () => {
  test('it opens, shows your data, and saves new sales', async (t) => {
    const { packs, net } = await online(t);
    const app = await packs.open();
    await ready(app);
    await order(app);
    net.now = 'off';
    await app.page.reload();
    await app.sees('Card Supply Co', 'main');
    await app.page.keyboard.press('s');
    await app.sheet.locator('.offer-item').first().click();
    await app.type('Sold for', 150);
    await app.press('Save sale');
    await app.closed();
    assert.equal((await app.list('sales')).length, 1);

    const second = await app.context.newPage(); // opening it fresh works too
    await second.goto(`${packs.url}#/sales`);
    await second.locator('.list-row').first().waitFor();
    await second.close();
    await app.done();
  });

  test('a new version shows up on the next refresh', async (t) => {
    const { packs, net, change } = await online(t);
    const app = await packs.open();
    await ready(app);
    await app.sees('Look around with example data');
    await change('js/views/overview.js', 'Look around with example data', 'See the new version');
    await app.page.reload();
    await app.sees('See the new version');
    net.now = 'off';
    await app.page.reload();
    await app.sees('See the new version');
    await app.done();
  });

  test('on a very slow connection the saved copy opens, all from one version', async (t) => {
    const { packs, net, change } = await online(t);
    const app = await packs.open();
    await ready(app);
    await change('js/views/overview.js', 'Look around with example data', 'See the new version');
    net.now = 'slow';
    const start = Date.now();
    await app.page.reload({ waitUntil: 'commit', timeout: 20_000 });
    await app.sees('Look around with example data');
    assert.ok(Date.now() - start < 6000, `opened in ${Date.now() - start} ms`);
    await app.done();
  });
});
