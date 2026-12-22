// Two devices, one private repository. GitHub is a stand-in, see github.mjs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until } from './app.mjs';
import { FakeGitHub } from './github.mjs';
import { drawSamples } from './samples.mjs';

const REPO = 'sam/packs-data';
const KEY = 'github_pat_good';
let packs;
let invoice;
before(async () => {
  packs = await launch();
  [invoice] = await drawSamples(packs.browser, 'invoice-table');
});
after(() => packs.stop());

const github = () => new FakeGitHub().repo(REPO).key(KEY, [REPO]);

async function connect(app, key = KEY) {
  await app.go('/settings');
  await app.type('GitHub key', key);
  await app.press('Connect');
}
async function connected(app) {
  await connect(app);
  await app.says('Sync is on');
  await until(async () => assert.match(await app.text('#sync'), /Synced/));
}
async function sell(app, price, { buyer } = {}) {
  await app.page.keyboard.press('s');
  await app.sheet.waitFor();
  await app.sheet.getByRole('combobox').first().click();
  await app.sheet.getByRole('combobox').first().fill('151 Booster Bundle');
  await app.sheet.getByRole('option').first().click();
  await app.type('Sold for', price);
  if (buyer) {
    await app.press('Buyer, order number, notes');
    await app.type('Buyer', buyer);
  }
  await app.press('Save sale');
  await app.closed();
}
async function order(app, { supplier = 'Card Supply Co', qty = 10, total = 500 } = {}) {
  await app.page.keyboard.press('n');
  await app.sheet.waitFor();
  await app.line(0, '151 Booster Bundle', qty, total);
  await app.type('Bought from', supplier);
  await app.press('Save order');
  await app.closed();
}
const alive = (records) => Object.values(records).filter((r) => !r.deleted);
const syncNow = async (app) => {
  await app.go('/settings');
  await app.press('Sync now');
};

describe('sync', { concurrency: 4 }, () => {
  test('a brand-new repository gets the data and the receipt', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await app.press('Add your first order');
    await app.attach(invoice);
    await app.filledIn();
    await app.press('Save order');
    await app.closed();
    assert.equal(hub.log.length, 0, 'nothing is sent before sync is on');

    await connected(app);
    await until(() => assert.equal(Object.keys(hub.repos[REPO].files).length, 2));
    const [saved] = alive(hub.data(REPO).orders);
    assert.equal(saved.supplier, 'Card Supply Co');
    assert.equal(saved.items.length, 3);
    const path = `files/${saved.files[0].id}.pdf`;
    assert.ok(hub.repos[REPO].files[path].bytes.equals(invoice.bytes), 'the receipt arrives unchanged');
    assert.deepEqual(hub.odd, [], 'only headers GitHub accepts from a web page');
    assert.ok(!JSON.stringify(hub.data(REPO)).includes(KEY), 'the key is never uploaded');

    // Nothing changed, so checking again only asks and doesn't save.
    const saves = hub.count('PUT');
    await app.press('Sync now');
    await until(() => assert.ok(hub.count('GET', 'data.json') >= 2));
    await app.page.waitForTimeout(300);
    assert.equal(hub.count('PUT'), saves);
    await app.done();
  });

  test('a second device joins with the code and changes go both ways', async () => {
    const hub = github();
    const desk = await packs.open({ github: hub, permissions: ['clipboard-read', 'clipboard-write'] });
    await desk.press('Add your first order');
    await desk.attach(invoice);
    await desk.filledIn();
    await desk.press('Save order');
    await desk.closed();
    await connected(desk);
    await until(() => assert.equal(hub.count('PUT', '/files/'), 1));
    await desk.press('Add your phone or another computer');
    await desk.sheet.getByRole('img', { name: 'Code to scan with your phone' }).waitFor();
    await desk.press('Copy code');
    const code = await desk.page.evaluate(() => navigator.clipboard.readText());
    await desk.press('Done');

    const phone = await packs.open({ github: hub, phone: true });
    await phone.page.goto('about:blank');
    await phone.page.goto(`${packs.url}#connect=${code}`);
    await phone.sees(REPO);
    assert.ok(!phone.page.url().includes('connect'), 'the key is taken out of the address bar');
    assert.equal(hub.count('GET', '/user'), 1, 'nothing is sent until you agree');
    await phone.press('Connect');
    await phone.says('This device is connected');
    assert.equal((await phone.list('orders')).length, 1);

    // The receipt comes down from GitHub the first time it is opened.
    await phone.go(`/orders/${(await phone.list('orders'))[0].id}`);
    await phone.page.locator('.receipt canvas').waitFor();
    assert.equal(hub.count('GET', '/files/'), 1);

    // Sell on the phone, see it on the computer.
    await phone.page.getByRole('button', { name: 'Add a sale or order' }).click();
    await phone.sheet.getByRole('button', { name: /^Log a sale/ }).click();
    await phone.sheet.locator('.offer-item').first().click();
    await phone.type('Sold for', 150);
    await phone.press('Save sale');
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 1));
    await syncNow(desk);
    await until(async () => assert.equal((await desk.list('sales')).length, 1));

    // Delete on the computer, gone on the phone.
    await desk.go(`/sales/${(await desk.list('sales'))[0].id}`);
    await desk.press('Delete sale');
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 0));
    await syncNow(phone);
    await until(async () => assert.equal((await phone.list('sales')).length, 0));
    assert.deepEqual(hub.odd, []);
    await Promise.all([desk.done(), phone.done()]);
  });

  test('two devices saving at the same moment keep both changes', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    // Another device gets its save in just before ours.
    hub.beforeSave = () => {
      const data = hub.data(REPO);
      data.sales['s-other'] = { id: 's-other', date: '2026-12-20', channelId: 'ebay', items: [], fees: 0, shipping: 0, updatedAt: Date.now(), createdAt: Date.now() };
      hub.put(REPO, 'data.json', JSON.stringify(data));
    };
    await sell(app, 140);
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 2), 9000);
    assert.equal((await app.list('sales')).length, 2);
    await app.done();
  });

  test('more than 1 MB of data still comes down', async () => {
    const hub = github();
    const at = Date.now();
    const big = { format: 1, orders: { o1: { id: 'o1', date: '2026-12-01', supplier: 'Big Supplier', items: [], files: [], notes: 'x'.repeat(1.3e6), updatedAt: at, createdAt: at } } };
    hub.put(REPO, 'data.json', JSON.stringify(big));
    const app = await packs.open({ github: hub });
    await connected(app);
    assert.equal((await app.list('orders'))[0].supplier, 'Big Supplier');
    assert.equal(hub.count('GET', '/git/blobs/'), 1);
    assert.equal(alive(hub.data(REPO).orders).length, 1);
    await app.done();
  });

  test('problems while connecting are explained, and nothing is switched on', async () => {
    const hub = github().repo('sam/open-data', { open: true }).key('github_pat_open', ['sam/open-data']).key('github_pat_readonly', [REPO], { write: false }).key('github_pat_elsewhere', ['sam/other']);
    hub.repo('sam/other');
    const app = await packs.open({ github: hub });
    await order(app);
    const tries = [
      ['github_pat_wrong', /GitHub didn’t accept your key/],
      ['github_pat_elsewhere', /GitHub can’t find that repository with this key/],
      ['github_pat_readonly', /Your key can’t save to this repository/],
      ['not a key ✓', /That doesn’t look like a GitHub key/],
    ];
    for (const [key, message] of tries) {
      await connect(app, key);
      await app.sees(message);
      assert.equal((await app.saved('settings'))?.sync ?? null, null, key);
    }
    await app.page.getByText('I used a different repository name').click();
    await app.type('Repository name', 'https://github.com/sam/open-data');
    await connect(app, 'github_pat_open');
    await app.sees(/is public, so anyone could see your numbers/);
    assert.deepEqual(hub.repos['sam/open-data'].files, {}, 'nothing was put in the public one');

    hub.trouble = () => 'offline';
    await connect(app, KEY);
    await app.sees(/No internet right now/);
    await app.done();
  });

  test('a key that runs out can be swapped for a new one', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    delete hub.keys[KEY];
    await app.press('Sync now');
    await app.sees('Sync needs a look');
    await app.sees(/It may have run out/);
    hub.key('github_pat_new', [REPO]);
    await sell(app, 151);
    await connect(app, 'github_pat_new');
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 1));
    await until(async () => assert.match(await app.text('#sync'), /Synced/));
    await app.done();
  });

  test('moving to a new repository takes the receipts along', async () => {
    const hub = github().repo('sam/second').key('github_pat_second', ['sam/second']);
    const app = await packs.open({ github: hub });
    await app.press('Add your first order');
    await app.attach(invoice);
    await app.filledIn();
    await app.press('Save order');
    await app.closed();
    await connected(app);
    await until(() => assert.equal(hub.count('PUT', '/files/'), 1));
    await app.press('Turn off sync on this device');
    await app.press('Turn off');
    await app.closed();
    await app.page.getByText('I used a different repository name').click();
    await app.type('Repository name', 'second');
    await connect(app, 'github_pat_second');
    await until(() => assert.equal(Object.keys(hub.repos['sam/second'].files).length, 2));

    // The same name again, but emptied out on GitHub.
    await until(async () => assert.match(await app.text('#sync'), /Synced/));
    hub.repos['sam/second'].files = {};
    await app.press('Sync now');
    await until(() => assert.equal(Object.keys(hub.repos['sam/second'].files).length, 2));
    await app.done();
  });

  test('without internet everything is kept, and sent once it is back', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    hub.trouble = () => 'offline';
    await sell(app, 149);
    await until(async () => assert.match(await app.text('.sidebar'), /Offline\. Will sync later/), 6000);
    assert.equal(alive(hub.data(REPO).sales).length, 0);
    hub.trouble = null;
    await app.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 1));
    await until(async () => assert.match(await app.text('.sidebar'), /Synced/));
    await app.done();
  });

  test('when GitHub asks for a break, Packs waits and says so', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    const until_ = Math.ceil(Date.now() / 1000) + 2;
    hub.trouble = () => (Date.now() < until_ * 1000 ? { status: 403, message: 'API rate limit exceeded', headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(until_) } } : null);
    await app.press('Sync now');
    await app.sees(/asked for a short break/);
    await sell(app, 148); // a change made during the break waits for its end
    await until(() => assert.equal(alive(hub.data(REPO).sales).length, 1), 9000);
    await app.done();
  });

  test('turning sync off keeps the data here and stops sending', async () => {
    const hub = github();
    const app = await packs.open({ github: hub });
    await order(app);
    await connected(app);
    await app.press('Turn off sync on this device');
    await app.press('Turn off');
    await app.closed();
    await app.sees('Make a private place for your data');
    const before_ = hub.log.length;
    await sell(app, 147);
    await app.page.waitForTimeout(3200);
    assert.equal(hub.log.length, before_);
    assert.equal((await app.list('orders')).length, 1);
    await app.done();
  });
});
