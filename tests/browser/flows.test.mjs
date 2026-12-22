// The everyday things, done the way a person does them.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launch, until } from './app.mjs';
import { drawSamples } from './samples.mjs';

const now = '2026-12-22T15:00:00-05:00';
const setup = { now, timezoneId: 'America/New_York' };
const BUNDLE = '151 Booster Bundle';
let packs;
let samples;
before(async () => {
  packs = await launch();
  const drawn = await Promise.all(['invoice-table', 'sale-ebay-phone', 'order-email-phone'].map((name) => drawSamples(packs.browser, name)));
  samples = Object.fromEntries(drawn.flat().map((s) => [s.name, s]));
});
after(() => packs.stop());

/** Saves an order of 151 bundles: 10 for $500 unless told otherwise. */
async function order(app, { qty = 10, total = 500, arrived = true, shipping } = {}) {
  await app.page.keyboard.press('n');
  await app.sheet.waitFor();
  await app.line(0, BUNDLE, qty, total);
  await app.type('Bought from', 'Card Supply Co');
  if (shipping) await app.type('Shipping', shipping);
  if (arrived) await app.pick('Arrived');
  await app.press('Save order');
  await app.closed();
}
async function sell(app, { price, place, packs: count } = {}) {
  await app.page.keyboard.press('s');
  await app.sheet.locator('.offer-item').first().click();
  if (place) await app.pick(place);
  if (count) {
    await app.pick('Single packs');
    await app.type('How many packs', count);
    await app.type('Total', price);
  } else await app.type('Sold for', price);
  await app.press('Save sale');
  await app.closed();
}

describe('everyday use', { concurrency: 4 }, () => {
  test('starts empty, with example data one tap away', async () => {
    const app = await packs.open(setup);
    await app.sees('Look around with example data');
    await app.press('Look around with example data');
    await app.sees('You’re looking at example data.');
    assert.match(await app.text(), /What you make on each 151 151 Booster Bundle Cost \$[\d.]+, sold for \$[\d.]+ \+\$\d+\.\d\d per bundle/);
    await app.press('Leave');
    await app.sees('Look around with example data');
    assert.equal((await app.list('orders')).length, 0, 'example data is never saved');
    await app.done();
  });

  test('an invoice fills in the whole order', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await app.filledIn();
    assert.equal(await app.value('Bought from'), 'Card Supply Co');
    assert.equal(await app.value('Order date'), '2026-12-14');
    assert.equal(await app.value('Order number'), 'INV-2048');
    assert.equal(await app.value('Shipping'), '18.50');
    assert.equal(await app.value('Tax'), '60.48');
    assert.deepEqual(await app.sheet.getByRole('combobox', { name: 'Product' }).evaluateAll((all) => all.map((el) => el.value)), [BUNDLE, 'Ascended Heroes Booster Bundle', 'Prismatic Evolutions Booster Bundle']);
    assert.match(await app.text('dialog .sheet-foot'), /Total \$942\.98/);
    await app.press('Save order');
    await app.says('Order saved');

    // It opens the order, with the receipt, and says it is on the way.
    const page = await app.text();
    assert.match(page, /Card Supply Co Mon, Dec 14, 2026 · INV-2048 .*\$942\.98 Total paid for 20 items/);
    assert.match(page, /On the way/);
    await app.page.locator('.detail .receipt canvas').waitFor();
    await app.press('Mark arrived');
    await app.says('Marked as arrived');
    await app.go('/stock');
    await app.sees('10 bundles');

    // Still there after closing the site and coming back.
    await app.page.reload();
    await app.go('/orders');
    await app.sees('INV-2048', 'main');
    await app.page.locator('.detail .receipt canvas').waitFor();

    // Adding the same invoice twice is noticed.
    await app.press('New order');
    await app.attach(samples['invoice-table']);
    await app.sees(/You already saved order INV-2048/);
    await app.done();
  });

  test('an eBay screenshot fills in the sale, and profit uses what was really paid', async () => {
    const app = await packs.open(setup);
    await order(app, { qty: 10, total: 500, shipping: 20 }); // $52 each
    await app.page.keyboard.press('s');
    await app.sheet.waitFor();
    await app.attach(samples['sale-ebay-phone']);
    await app.filledIn('screenshot');
    assert.equal(await app.sheet.getByRole('radio', { name: 'eBay' }).isChecked(), true);
    assert.equal(await app.value('Date sold'), '2026-12-16');
    assert.equal(await app.value('Order number'), '12-34567-89012');
    assert.equal(await app.value('eBay fees'), '22.37');
    await app.type('Shipping you paid', 5.5);
    await app.press('Save sale');
    // 154.99 - 22.37 fees - 5.50 shipping - 52.00 cost
    await app.says('Sale saved. You made $75.12');
    const page = await app.text('.split-detail');
    assert.match(page, /Sold for \$154\.99 eBay fees [−-]\$22\.37 Shipping you paid [−-]\$5\.50 What you paid for it [−-]\$52\.00 Profit \+\$75\.12/);
    await app.page.locator('.detail .receipt img').waitFor();
    await app.go('/stock');
    await app.sees('9 bundles');
    await app.done();
  });

  test('scan tells orders and sales apart', async () => {
    const app = await packs.open(setup);
    await app.go('/scan');
    await app.sheet.waitFor();
    await app.attach(samples['sale-ebay-phone']);
    await app.sheet.getByRole('heading', { name: 'New sale' }).waitFor({ timeout: 20_000 });
    assert.equal(await app.value('Sold for'), '154.99');
    // If it ever guesses wrong, one tap switches it.
    await app.press('It’s an order');
    await app.sheet.getByRole('heading', { name: 'New order' }).waitFor();
    assert.equal(await app.sheet.locator('.attached').count(), 1, 'the picture stays attached');
    await app.press('Cancel');
    await app.press('Discard');
    await app.closed();

    await app.go('/scan');
    await app.sheet.waitFor();
    await app.attach(samples['invoice-table']);
    await app.sheet.getByRole('heading', { name: 'New order' }).waitFor({ timeout: 20_000 });
    assert.equal(await app.value('Order number'), 'INV-2048');
    assert.equal((await app.list('orders')).length, 0, 'nothing is saved until you press Save');
    await app.done();
  });

  test('a picture pasted anywhere opens the right form', async () => {
    const app = await packs.open(setup);
    await app.page.evaluate((data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const items = new DataTransfer();
      items.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: items, bubbles: true }));
    }, samples['order-email-phone'].bytes.toString('base64'));
    await app.sheet.getByRole('heading', { name: 'New order' }).waitFor({ timeout: 20_000 });
    assert.equal(await app.value('Order number'), 'PX-7741');
    await app.done();
  });

  test('the vending machine: fill it, count it, see what sold', async () => {
    const app = await packs.open(setup);
    await order(app, { qty: 10, total: 480 }); // $48 a bundle, $8 a pack
    await app.go('/stock');
    await app.press('Move');
    await app.sheet.getByRole('combobox', { name: 'Product' }).fill(BUNDLE);
    await app.sheet.getByRole('option').first().click();
    await app.type('How many', 2);
    await app.press('Move');
    await app.says('Moved to Vending machine');
    await app.closed();
    assert.match(await app.text('.split-detail'), /At home 8 bundles Vending machine 2 bundles/);

    await app.press('Count machine');
    await app.type('Packs left now', 5);
    await app.type('Price per pack', 15);
    await app.type('Packs added', 6);
    assert.match(await app.text('dialog .sheet-foot'), /7 packs sold \$105\.00/);
    await app.press('Save count');
    await app.says('7 packs sold for $105.00');
    await app.closed();
    // 12 in, 7 sold, 6 added. Home lost one more bundle.
    assert.match(await app.text('.split-detail'), /At home 7 bundles Vending machine 1 bundle, 5 packs/);
    const [sale] = await app.list('sales');
    assert.deepEqual([sale.channelId, sale.items[0].unit, sale.items[0].qty, sale.items[0].total], ['vending', 'pack', 7, 105]);
    await app.go(`/sales/${sale.id}`);
    assert.match(await app.text('.split-detail'), /What you paid for it \$8\.00 each [−-]\$56\.00 Profit \+\$49\.00/);

    // One undo takes the whole count back.
    await app.press('Undo');
    await until(async () => assert.equal((await app.list('sales')).length, 0));
    assert.equal((await app.list('moves')).length, 1);
    await app.done();
  });

  test('restock dates count down and move on after an order', async () => {
    const app = await packs.open(setup);
    await app.go('/restock');
    await app.press('Set your first date');
    await app.sheet.getByRole('combobox', { name: 'Product' }).fill(BUNDLE);
    await app.sheet.getByRole('option').first().click();
    await app.choose('You can order', 'Every so many days');
    await app.type('Days between orders', 14);
    await app.type(/^Next date/, '2026-12-24');
    await app.type('Limit per order', 20);
    await app.type('Supplier', 'Card Supply Co');
    assert.match(await app.text('dialog .sheet-foot'), /Next order In 2 days|Next order .*Dec 24/);
    await app.press('Save');
    await app.closed();
    assert.match(await app.text(), /Coming up 151 151 Booster Bundle None in stock In 2 days Thu, Dec 24 · every 14 days · limit 20/);

    // The calendar reminder.
    await app.press('Add to your calendar');
    const [file] = await Promise.all([app.page.waitForEvent('download'), app.press('Apple or Outlook calendar')]);
    const ics = await readFile(await file.path(), 'utf8');
    assert.match(ics, /DTSTART;VALUE=DATE:20261224/);
    assert.match(ics, /SUMMARY:Order 151 Booster Bundle \(limit 20\)/);
    await app.closed();

    // A little later: Order fills itself in from the rule, and the next date moves 14 days on.
    await app.page.clock.setFixedTime(new Date('2026-12-22T17:30:00-05:00'));
    await app.press('Order');
    assert.equal(await app.value('How many'), '20');
    assert.equal(await app.value('Bought from'), 'Card Supply Co');
    await app.sheet.getByLabel(/^Total/).first().fill('960');
    await app.press('Save order');
    await app.closed();
    await app.go('/restock');
    assert.match(await app.text(), /In 14 days Tue, Jan 5 · every 14 days/, 'ordered two days early, and the date still moved on');
    assert.match(await app.text(), /On the way 151 151 Booster Bundle 20 items/);
    await app.done();
  });

  test('editing, deleting and undoing', async () => {
    const app = await packs.open(setup);
    await order(app);
    await sell(app, { price: 160, place: 'Facebook' });
    await app.says('Sale saved. You made $110.00');
    await app.press('Edit');
    await app.type('Sold for', 170);
    await app.press('Save');
    await app.says('Changes saved');
    await app.closed();
    assert.match(await app.text('.split-detail'), /\+\$120\.00/);
    await app.press('Undo');
    await until(async () => assert.match(await app.text('.split-detail'), /\+\$110\.00/));

    await app.press('Delete sale');
    await app.says('Sale deleted');
    await app.sees('Your sales will live here');
    await app.press('Undo');
    await until(async () => assert.equal((await app.list('sales')).length, 1));

    // Deleting the order leaves the sale without a cost, and says so instead of guessing.
    await app.go('/orders');
    await app.press('Delete order');
    await app.go('/sales');
    await app.sees('No cost yet', '.split-detail');
    await app.done();
  });

  test('a sale without an order never shows a made-up profit, and fills in once the order is there', async () => {
    const app = await packs.open(setup);
    await app.press('Log a sale');
    await app.sheet.getByRole('combobox', { name: 'Product' }).fill('Surging Sparks Booster Box');
    await app.sheet.getByRole('option').first().click();
    await app.pick('Facebook');
    await app.type('Sold for', 160);
    await app.press('Save sale');
    await app.closed();
    assert.match(await app.text('.split-list'), /December 2026 No cost yet/);

    await app.go('/stock');
    await app.sees('Sold so far', '.split-detail');
    const stock = await app.text('.split-detail');
    assert.match(stock, /Profit so far No cost yet/);
    assert.doesNotMatch(stock, /You keep/);

    await app.go('/data');
    await app.sees('No cost yet for 1 sale');
    const charts = await app.text();
    assert.match(charts, /You keep – Of every sale/);
    assert.match(charts, /Facebook – 1 sale, \$160\.00 in/);
    assert.match(charts, /Cost not known yet \$160\.00 Profit \$0\.00/);
    await app.go('/data/products');
    await app.sees('Tap a heading to sort.');
    assert.match(await app.text('main tbody'), /Surging Sparks Booster Box 0 1 box None – \$160\.00 – \$160\.00 – –/);
    await app.go('/data/reports');
    await app.sees('No cost yet for 1 sale');

    await app.press('Add order');
    await app.sheet.getByLabel(/^Total/).fill('120');
    await app.pick('Arrived');
    await app.press('Save order');
    await app.closed();
    await app.go('/data');
    await app.sees('Where your sales money goes');
    const after_ = await app.text();
    assert.doesNotMatch(after_, /No cost yet|Cost not known/);
    assert.match(after_, /Profit \$40\.00/);
    assert.match(after_, /You keep 25% Of every sale/);
    await app.done();
  });

  test('the forms say what is missing and never lose typing by accident', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    await app.press('Save order');
    await app.sees('Add at least one product.');
    await app.line(0, BUNDLE, 10);
    await app.press('Save order');
    await app.sees('Add what you paid. Type 0 if it was free.');
    await app.sheet.getByLabel(/^Each/).fill('48.5');
    assert.match(await app.text('dialog .sheet-foot'), /\$485\.00/);
    await app.page.keyboard.press('Escape');
    await app.sees('Discard what you typed?');
    await app.press('Keep editing');
    assert.match(await app.text('dialog .sheet-foot'), /\$485\.00/);
    await app.type('Order date', '');
    await app.press('Save order');
    await app.sees('Pick the order date.');
    await app.type('Order date', '2026-12-20');
    await app.page.keyboard.press('Control+Enter');
    await app.says('Order saved');
    await app.closed();

    await app.page.keyboard.press('s');
    await app.sheet.locator('.offer-item').first().click();
    await app.press('Save sale');
    assert.equal(await app.sheet.locator('.cell.invalid').count(), 1);
    assert.equal((await app.list('sales')).length, 0);
    await app.type('How many bundles', 12);
    await app.sees(/That’s 12 packs more than you have/);
    await app.done();
  });

  test('a brand-new product can be typed in, sold whole or as packs', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    const picker = app.sheet.getByRole('combobox', { name: 'Product' });
    await picker.fill('Surging Sparks Booster Box');
    await app.sheet.getByRole('option').first().click();
    await app.sheet.getByLabel('How many').fill('1');
    await app.sheet.getByLabel(/^Total/).fill('144');
    await app.pick('Arrived');
    await app.press('Save order');
    await app.closed();
    await sell(app, { price: 12, place: 'Facebook', packs: 2 }); // 36 packs in a box, $4 each
    await app.says('Sale saved. You made $4.00');
    await app.go('/stock');
    await app.sees('34 packs');
    await app.done();
  });

  test('every chart, table and spreadsheet works', async () => {
    const app = await packs.open(setup);
    await app.press('Look around with example data');
    await app.sees('Next up');
    await app.go('/data');
    await app.sees('Where your sales money goes');
    const tables = app.main.getByRole('button', { name: 'Table', exact: true });
    const count = await tables.count();
    assert.ok(count >= 10, `${count} charts`);
    for (let n = 0; n < count; n++) await tables.first().click();
    assert.ok((await app.main.locator('table').count()) >= count);
    for (const range of ['30D', '90D', '1Y', 'All']) await app.pick(range);
    await app.choose('Product', BUNDLE);
    await app.choose('Place', 'eBay');
    assert.match(await app.text(), /Profit \$[\d,]+\.\d\d/);

    await app.go('/data/products');
    await app.main.getByRole('button', { name: 'You keep' }).click();
    const [products] = await Promise.all([app.page.waitForEvent('download'), app.press('Spreadsheet')]);
    const csv = await readFile(await products.path(), 'utf8');
    assert.match(csv, /151 Booster Bundle/);
    await app.go('/data/reports');
    for (const name of ['Monthly summary', 'Every sale', 'Every order']) {
      const [file] = await Promise.all([app.page.waitForEvent('download'), app.press(name)]);
      const lines = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/);
      assert.ok(lines.length > 3, `${name}: ${lines.length} lines`);
      assert.equal(new Set(lines.map((l) => l.replace(/"[^"]*"/g, '').split(',').length)).size, 1, `${name} has the same columns on every line`);
    }
    await app.go('/data/history');
    const search = app.main.getByRole('searchbox');
    await search.fill('ebay');
    assert.ok(!/Facebook/.test(await app.text('main .page')));
    await app.done();
  });

  test('a backup file brings everything back, receipts included', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    await app.attach(samples['invoice-table']);
    await app.filledIn();
    await app.press('Save order');
    await app.closed();
    await app.go('/settings');
    const [file] = await Promise.all([app.page.waitForEvent('download'), app.press('Save a backup file')]);
    const path = await file.path();
    const before_ = await app.list('orders');

    await app.main.getByRole('button', { name: /^Erase everything/ }).click();
    await app.press('Erase everything');
    await app.says('This device is empty now');
    assert.equal(await app.saved(), undefined);

    await app.go('/settings');
    const [chooser] = await Promise.all([app.page.waitForEvent('filechooser'), app.press('Restore from a backup file')]);
    await chooser.setFiles(path);
    await app.sees(/This adds 1 order and 0 sales from/);
    await app.press('Restore');
    await app.says('Backup restored');
    assert.deepEqual(await app.list('orders'), before_);
    await app.go('/orders');
    await app.page.locator('.detail .receipt canvas').waitFor();
    await app.done();
  });

  test('two tabs stay in step, and erasing in one empties both', async () => {
    const app = await packs.open(setup);
    const second = await app.context.newPage();
    await second.goto(`${packs.url}#/orders`);
    await second.getByText('Your orders will live here').waitFor();
    await order(app);
    await second.locator('.list-row').getByText('Card Supply Co').waitFor();
    await app.go('/settings');
    await app.main.getByRole('button', { name: /^Erase everything/ }).click();
    await app.press('Erase everything');
    await second.getByText('Your orders will live here').waitFor();
    await second.close();
    await app.done();
  });
});
