// Rare moments where data could get lost or mixed up: bad timing, two tabs, a full device.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launch, until } from './app.mjs';
import { FakeGitHub } from './github.mjs';
import { drawSamples } from './samples.mjs';

const now = '2026-12-22T15:00:00-05:00';
const setup = { now, timezoneId: 'America/New_York' };
const BUNDLE = '151 Booster Bundle';
const REPO = 'sam/packs-data';
const KEY = 'github_pat_good';
const DAY = 864e5;
let packs;
let samples;
before(async () => {
  packs = await launch();
  const drawn = await Promise.all(['invoice-table', 'order-email-phone', 'sale-ebay-phone'].map((name) => drawSamples(packs.browser, name)));
  samples = Object.fromEntries(drawn.flat().map((s) => [s.name, s]));
});
after(() => packs.stop());

async function order(app, { qty = 10, total = 500, arrived = true } = {}) {
  await app.page.keyboard.press('n');
  await app.sheet.waitFor();
  await app.line(0, BUNDLE, qty, total);
  await app.type('Bought from', 'Card Supply Co');
  if (arrived) await app.pick('Arrived');
  await app.press('Save order');
  await app.closed();
}
async function sell(app, { price, place } = {}) {
  await app.page.keyboard.press('s');
  await app.sheet.locator('.offer-item').first().click();
  if (place) await app.pick(place);
  await app.type('Sold for', price);
  await app.press('Save sale');
  await app.closed();
}
const lines = (app) => app.sheet.getByRole('combobox', { name: 'Product' }).evaluateAll((all) => all.map((el) => el.value));
const readingIsDone = async (app, files) => {
  await until(async () => assert.equal(await app.sheet.locator('.attached').count(), files), 20_000);
  await app.sheet.locator('.reading').waitFor({ state: 'detached', timeout: 20_000 });
};

describe('keeping data safe', { concurrency: 4 }, () => {
  test('big photos get smaller, but long screenshots stay readable', async () => {
    const app = await packs.open(setup);
    const [photo, long] = await app.page.evaluate(async () => {
      const { shrink } = await import(new URL('js/read/image.js', document.baseURI).href);
      const make = async (width, height) => {
        const canvas = Object.assign(document.createElement('canvas'), { width, height });
        const ctx = canvas.getContext('2d');
        for (let i = 0; i < 4000; i++) {
          ctx.fillStyle = `hsl(${(i * 47) % 360} 60% 50%)`;
          ctx.fillRect((i * 97) % width, (i * 193) % height, 60, 40);
        }
        const big = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.95));
        const small = await createImageBitmap(await shrink(big));
        return [small.width, small.height];
      };
      return [await make(4032, 3024), await make(1170, 6000)];
    });
    assert.deepEqual(photo, [2000, 1500]);
    assert.ok(long[0] >= 700, `it was ${long.join(' by ')}`);
    await app.done();
  });

  test('a reader that does not download says so, and works on the next try', async () => {
    const parts = { 'eng.traineddata.gz': 'sale-ebay-phone', 'core-simd-lstm.wasm.js': 'sale-ebay-phone', 'pdf.min.mjs': 'invoice-table', 'pdf.worker.min.mjs': 'invoice-table' };
    await Promise.all(
      Object.entries(parts).map(async ([part, sample]) => {
        const sale = sample.startsWith('sale');
        const app = await packs.open(setup);
        await app.context.route(`**/${part}`, (route) => route.abort());
        await app.page.keyboard.press(sale ? 's' : 'n');
        await app.attach(samples[sample]);
        await app.sheet.getByText('The reader couldn\u2019t load. It needs the internet the first time.').waitFor({ timeout: 15_000 });
        await app.context.unroute(`**/${part}`);
        await app.attach(samples[sample]);
        await app.filledIn(sale ? 'screenshot' : 'receipt');
        await app.done();
      }),
    );
  });

  test('a receipt is kept even when you save before it has been read', async () => {
    const app = await packs.open(setup);
    let go;
    const gate = new Promise((resolve) => (go = resolve));
    await app.context.route('**/lib/pdfjs/**', async (route) => {
      await gate;
      await route.continue();
    });
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await app.sees('Reading your receipt');
    await app.line(0, BUNDLE, 10, 480);
    await until(async () => assert.equal(await app.sheet.locator('.attached').count(), 1));
    await app.press('Save order');
    await app.closed();
    go();
    const [saved] = await app.list('orders');
    assert.equal(saved.files.length, 1);
    await app.page.locator('.detail .receipt canvas').waitFor();
    await app.done();
  });

  test('saving waits for a picture that is still being stored', async () => {
    const app = await packs.open(setup);
    await app.page.evaluate(() => {
      const make = self.createImageBitmap;
      self.createImageBitmap = async (...args) => {
        await new Promise((resolve) => (window.letGo = resolve));
        return make(...args);
      };
    });
    await order(app);
    await app.press('Edit');
    await app.attach(samples['order-email-phone']);
    await app.press('Save');
    await app.page.waitForTimeout(200);
    assert.equal(await app.page.locator('dialog[open]').count(), 1, 'still open');
    const letGo = setInterval(() => app.page.evaluate(() => window.letGo?.()).catch(() => {}), 50);
    await app.closed();
    clearInterval(letGo);
    assert.equal((await app.list('orders'))[0].files.length, 1);
    await app.done();
  });

  test('typing fast never lands in the wrong field', async () => {
    const app = await packs.open(setup);
    await app.page.keyboard.press('n');
    await app.sheet.waitFor();
    const field = (name) => app.sheet.locator('.item').getByLabel(name);
    const [many, total] = await Promise.all([field('How many').elementHandle(), field(/^Total/).elementHandle()]);
    // On a busy device both of these can happen before the page gets a moment to react.
    await app.page.evaluate(([a, b]) => (a.focus(), b.focus()), [many, total]);
    await app.page.waitForTimeout(60);
    assert.ok(await total.evaluate((el) => document.activeElement === el));
    await app.page.keyboard.type('640');
    await many.focus();
    await app.page.waitForTimeout(30);
    await app.page.keyboard.type('10');
    assert.equal(await field('Each').inputValue(), '64.00', 'the total you typed stays');
    assert.equal(await field(/^Total/).inputValue(), '640.00');
    await app.context.close();
  });

  test('a second receipt only fills in what is still empty', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await readingIsDone(app, 1);
    const first = await lines(app);
    assert.equal(first.length, 3);
    await app.attach(samples['order-email-phone']);
    await readingIsDone(app, 2);
    assert.deepEqual(await lines(app), first);
    assert.equal(await app.value('Order number'), 'INV-2048');
    assert.equal(await app.value('Order date'), '2026-12-14');
    await app.press('Save order');
    await app.closed();

    // The same goes for an order that is already saved.
    const [before_] = await app.list('orders');
    await app.press('Edit');
    await app.attach(samples['order-email-phone']);
    await readingIsDone(app, 3);
    await app.press('Save');
    await app.closed();
    const [after_] = await app.list('orders');
    assert.equal(after_.files.length, 3);
    assert.deepEqual({ ...after_, files: 0, updatedAt: 0 }, { ...before_, files: 0, updatedAt: 0 });
    await app.done();
  });

  test('a screenshot added to a saved sale leaves its numbers alone', async () => {
    const app = await packs.open(setup);
    await order(app);
    await sell(app, { price: 100, place: 'Facebook' });
    await app.press('Edit');
    await app.attach(samples['sale-ebay-phone']);
    await readingIsDone(app, 1);
    assert.equal(await app.sheet.getByRole('radio', { name: 'Facebook' }).isChecked(), true);
    assert.equal(await app.value('Sold for'), '100.00');
    assert.equal(await app.value('Date sold'), '2026-12-22');
    assert.equal(await app.value('Order number'), '12-34567-89012', 'an empty field is filled in');
    await app.done();
  });

  test('editing a sale changes only what you change', async () => {
    const app = await packs.open(setup);
    await order(app);
    await sell(app, { price: 100, place: 'eBay' });
    await app.press('Edit');
    assert.equal(await app.value(/^eBay fees/), '13.65');
    await app.pick('Vending machine');
    assert.equal(await app.sheet.getByRole('radio', { name: 'Whole bundle' }).isChecked(), true, 'still one whole bundle');
    assert.equal(await app.value(/^Vending machine fees/), '0.00', 'the usual eBay fee does not come along');
    await app.press('Save');
    await app.closed();
    assert.match(await app.text('.split-detail'), /\+\$50\.00/);

    await app.press('Edit');
    await app.type(/^Vending machine fees/, 3);
    await app.press('Save');
    await app.closed();
    await app.press('Edit');
    await app.pick('eBay');
    assert.equal(await app.value(/^eBay fees/), '3.00', 'a fee you typed stays');
    await app.done();
  });

  test('restoring a backup brings back what was deleted since', async () => {
    const app = await packs.open({ timezoneId: 'America/New_York' });
    await order(app);
    await sell(app, { price: 150, place: 'Facebook' });
    await app.go('/settings');
    const [file] = await Promise.all([app.page.waitForEvent('download'), app.press('Save a backup file')]);
    const path = await file.path();
    await app.go('/orders');
    await app.press('Delete order');
    await app.says('Order deleted');
    await app.go('/sales');
    await app.press('Edit');
    await app.type('Sold for', 160); // newer than the backup, so this one stays
    await app.press('Save');
    await app.closed();
    await app.go('/settings');
    const [chooser] = await Promise.all([app.page.waitForEvent('filechooser'), app.press('Restore from a backup file')]);
    await chooser.setFiles(path);
    await app.press('Restore');
    await app.says('Backup restored');
    await until(async () => assert.equal((await app.list('orders')).length, 1));
    assert.equal((await app.list('sales'))[0].items[0].total, 160);
    await app.done();
  });

  test('a setting changed in one tab survives a change in another', async () => {
    const app = await packs.open(setup);
    const second = await app.context.newPage();
    await second.goto(`${packs.url}#/settings`);
    await second.getByText('Read with Claude').click();
    await second.getByLabel('Claude API key').fill('sk-ant-test');
    await second.getByRole('button', { name: 'Save', exact: true }).click();
    await until(async () => assert.equal((await app.saved('settings')).claude.key, 'sk-ant-test'));
    await order(app);
    await sell(app, { price: 150, place: 'Facebook' });
    await until(async () => assert.equal((await app.saved('settings')).lastChannel, 'facebook'));
    assert.equal((await app.saved('settings')).claude.key, 'sk-ant-test');
    await second.close();
    await app.done();
  });

  test('old files nobody uses are cleaned up, and nothing else', async () => {
    const app = await packs.open();
    await app.page.clock.install();
    const file = (name, days, at = days) => ({ id: `f-${(Date.now() - days * DAY).toString(36)}${name}`, name, type: 'text/plain', ext: 'txt', size: 2, synced: '', at: Date.now() - at * DAY });
    const files = [file('unused', 3), file('used', 3), file('today', 0), file('restored', 9, 0)];
    const note = files[1];
    const made = { createdAt: 1, updatedAt: 1 };
    const state = { orders: { o: { id: 'o', date: '2026-12-01', supplier: 'A', items: [], files: [note], ...made } } };
    await app.putFiles(files);
    await app.load(state);
    await app.page.clock.fastForward(20_000);
    await until(async () => assert.deepEqual((await app.files()).map((f) => f.name).sort(), ['restored', 'today', 'used']));

    // When the data can't be read, it isn't known what is used. Then nothing is touched.
    await app.putFiles(files);
    await app.page.addInitScript(() => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        if (this.name === 'kv') throw new DOMException('Broken', 'UnknownError');
        return get.apply(this, args);
      };
    });
    await app.page.reload();
    await app.sees(/isn’t letting Packs save/);
    await app.page.clock.fastForward(20_000);
    await app.page.waitForTimeout(300);
    assert.equal((await app.files()).length, 4);
    await app.done();
  });

  test('a full device says that the receipt was not kept', async () => {
    const app = await packs.open(setup);
    await app.page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'files') throw new DOMException('Full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await app.says(/out of space, so the file wasn’t kept/);
    await until(async () => assert.equal((await lines(app)).length, 3)); // it is still read
    await app.press('Save order');
    await app.closed();
    assert.equal((await app.list('orders'))[0].files.length, 0);
    await app.done();
  });
});

describe('keeping data safe while syncing', { concurrency: 4 }, () => {
  const made = (at) => ({ createdAt: at, updatedAt: at });
  const orderFrom = (id, supplier) => ({ id, date: '2026-12-01', supplier, items: [], files: [], notes: '', ...made(Date.now()) });
  const hubWith = (...orders) => {
    const hub = new FakeGitHub().repo(REPO).key(KEY, [REPO]);
    if (orders.length) hub.put(REPO, 'data.json', JSON.stringify({ format: 1, orders: Object.fromEntries(orders.map((o) => [o.id, o])) }));
    return hub;
  };
  const connected = async (app) => {
    await app.go('/settings');
    await app.type('GitHub key', KEY);
    await app.press('Connect');
    await app.says('Sync is on');
    await until(async () => assert.match(await app.text('#sync'), /Synced/));
  };
  /** Holds the next download up on its way. Returns a function that lets it through. */
  const holdDownload = async (hub, app) => {
    let release;
    hub.hold = (method, path) => (method === 'GET' && path.endsWith('data.json') ? new Promise((resolve) => (release = resolve)) : null);
    await app.press('Sync now');
    await until(() => assert.ok(release));
    hub.hold = null;
    return release;
  };

  test('opening Packs again only saves to GitHub when something changed', async () => {
    const hub = hubWith();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    const saves = hub.count('PUT');
    const asked = hub.count('GET', 'data.json');
    await app.page.reload();
    await until(() => assert.ok(hub.count('GET', 'data.json') > asked));
    await until(async () => assert.match(await app.text('.sidebar'), /Synced/));
    assert.equal(hub.count('PUT'), saves);
    await app.done();
  });

  test('a receipt that collides with another save goes up anyway', async () => {
    const hub = hubWith();
    const app = await packs.open({ github: hub });
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await readingIsDone(app, 1);
    await app.press('Save order');
    await app.closed();
    let collisions = 2;
    hub.trouble = (method, path) => (method === 'PUT' && path.includes('/files/') && collisions-- > 0 ? { status: 409, message: 'is at 1111 but expected 2222' } : null);
    await connected(app);
    await until(() => assert.equal(Object.keys(hub.repos[REPO].files).length, 2), 9000);
    await app.done();
  });

  test('erasing while GitHub is answering really leaves it empty', async () => {
    const hub = hubWith(orderFrom('o-1', 'First'));
    const app = await packs.open({ github: hub });
    await connected(app);
    hub.put(REPO, 'data.json', JSON.stringify({ format: 1, orders: { 'o-1': orderFrom('o-1', 'First'), 'o-2': orderFrom('o-2', 'Second') } }));
    const release = await holdDownload(hub, app);
    await app.main.getByRole('button', { name: /^Erase everything/ }).click();
    await app.press('Erase everything');
    await app.says('This device is empty now');
    release();
    await app.page.waitForTimeout(600);
    assert.equal(await app.saved(), undefined);
    await app.sees('Look around with example data');
    assert.equal(Object.keys(hub.data(REPO).orders).length, 2, 'GitHub still has it all');
    await app.done();
  });

  test('erasing in the middle of connecting stops it', async () => {
    const hub = hubWith(orderFrom('o-1', 'First'));
    const app = await packs.open({ github: hub });
    let release;
    hub.hold = (method, path) => (path.endsWith('data.json') ? new Promise((resolve) => (release = resolve)) : null);
    await app.go('/settings');
    await app.type('GitHub key', KEY);
    await app.press('Connect');
    await until(() => assert.ok(release));
    await app.main.getByRole('button', { name: /^Erase everything/ }).click();
    await app.press('Erase everything');
    await app.says('This device is empty now');
    hub.hold = null;
    release();
    await app.page.waitForTimeout(500);
    assert.equal(await app.saved(), undefined);
    assert.equal((await app.saved('settings'))?.sync ?? null, null);
    assert.equal(hub.count('PUT'), 0);
    await app.done();
  });

  test('a backup has every receipt, and bringing it back reaches GitHub', async () => {
    const hub = hubWith();
    const desk = await packs.open({ github: hub });
    await desk.press('Add your first order');
    await desk.attach(samples['invoice-table']);
    await readingIsDone(desk, 1);
    await desk.press('Save order');
    await desk.closed();
    await connected(desk);
    await until(() => assert.equal(Object.keys(hub.repos[REPO].files).length, 2));

    // The phone never opened this receipt, so it only has the note about it.
    const phone = await packs.open({ github: hub, phone: true });
    await connected(phone);
    assert.equal((await phone.files()).length, 0);
    const [file] = await Promise.all([phone.page.waitForEvent('download'), phone.press('Save a backup file')]);
    await phone.says('Backup saved');
    const path = await file.path();
    const inside = JSON.parse(await readFile(path, 'utf8'));
    const [kept] = inside.files;
    assert.equal(inside.files.length, 1);
    assert.ok(Buffer.from(kept.data.split(',')[1], 'base64').equals(samples['invoice-table'].bytes));

    // Something from before, brought back while nothing else has changed.
    inside.state.orders['o-old'] = { ...orderFrom('o-old', 'Old Supplier'), ...made(1000) };
    inside.files.push({ ...kept, id: 'f-broken', data: 'nothing' });
    const [chooser] = await Promise.all([phone.page.waitForEvent('filechooser'), phone.press('Restore from a backup file')]);
    await chooser.setFiles({ name: 'packs-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(inside)) });
    await phone.press('Restore');
    await phone.says('Backup restored, but 1 receipt couldn’t be saved here');
    await until(() => assert.equal(hub.data(REPO).orders['o-old']?.supplier, 'Old Supplier'));
    await Promise.all([desk.done(), phone.done()]);
  });

  test('example data never ends up on GitHub or in your own data', async () => {
    const hub = hubWith(orderFrom('o-1', 'First'));
    const app = await packs.open({ github: hub });
    await connected(app);
    hub.put(REPO, 'data.json', JSON.stringify({ format: 1, orders: { 'o-1': orderFrom('o-1', 'First'), 'o-2': orderFrom('o-2', 'Second') } }));
    const release = await holdDownload(hub, app);
    await app.main.getByRole('button', { name: /^Look around with example data/ }).click();
    await app.sees('Next up');
    release();
    await app.page.waitForTimeout(3200); // longer than a save waits before it is sent
    assert.deepEqual(Object.keys(hub.data(REPO).orders).sort(), ['o-1', 'o-2']);
    assert.ok(!(await app.text()).includes('Second'), 'your own orders stay out of the example');
    await app.press('Leave'); // it catches up by itself
    await until(async () => assert.deepEqual((await app.list('orders')).map((o) => o.id).sort(), ['o-1', 'o-2']));
    await app.done();
  });
});
