// Phone use: quick sales, dragging forms away, and every screen fitting every size.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until } from './app.mjs';

const setup = { phone: true, now: '2026-12-22T15:00:00-05:00', timezoneId: 'America/New_York' };
const BUNDLE = '151 Booster Bundle';
let packs;
before(async () => {
  packs = await launch();
});
after(() => packs.stop());

const plus = (app) => app.page.getByRole('button', { name: 'Add a sale or order' }).click();

describe('on a phone', { concurrency: 4 }, () => {
  test('an order and a sale take a few taps', async () => {
    const app = await packs.open(setup);
    await app.press('Add your first order');
    assert.equal(await app.page.evaluate(() => document.activeElement.matches('input, select, textarea')), false, 'the keyboard stays away until you tap a field');
    await app.line(0, BUNDLE, 10, 500);
    await app.pick('Arrived');
    const save = await app.sheet.getByRole('button', { name: 'Save order' }).boundingBox();
    assert.ok(save.y + save.height <= 844 && save.height >= 44, 'Save is always in reach');
    await app.press('Save order');
    await app.says('Order saved');
    await app.closed();

    await plus(app);
    await app.sheet.getByRole('button', { name: /^Log a sale/ }).click();
    await app.sheet.locator('.offer-item').first().click();
    await app.type('Sold for', 155);
    await app.pick('Facebook');
    await app.press('Save sale');
    await app.says('Sale saved. You made $105.00');
    await app.closed();

    // The list, then the sale, then back.
    await app.page.locator('.tab-bar').getByText('Sales').click();
    await app.page.locator('.list-row').first().click();
    await app.sees('How it adds up');
    await app.page.goBack();
    await app.page.locator('.list-row').first().waitFor();
    await app.page.locator('.tab-bar').getByText('More').click();
    await app.page.locator('main').getByRole('link', { name: /^Data/ }).click();
    await app.sees('Where your sales money goes');
    await app.done();
  });

  test('a form can be dragged away, but never with something typed in it', async () => {
    const app = await packs.open({ ...setup, now: undefined, moving: true });
    const drag = async (by) => {
      const head = await app.sheet.locator('.sheet-head').boundingBox();
      const [x, y] = [head.x + head.width / 2, head.y + 8];
      await app.page.mouse.move(x, y);
      await app.page.mouse.down();
      for (let i = 1; i <= 8; i++) await app.page.mouse.move(x, y + (by * i) / 8);
      await app.page.mouse.up();
    };
    await app.press('Log a sale');
    await app.sheet.locator('.sheet-head').waitFor();
    await app.page.waitForTimeout(600);
    await drag(60);
    await app.page.waitForTimeout(600);
    assert.equal(await app.sheet.count(), 1, 'a small pull springs back');
    await drag(600);
    await app.closed();

    await app.press('Log a sale');
    await app.page.waitForTimeout(600);
    await app.type('Shipping you paid', 5);
    await drag(600);
    await app.sees('Discard what you typed?');
    await app.press('Keep editing');
    assert.equal(await app.value('Shipping you paid'), '5.00');
    await app.done();
  });

  test('a long list loads while you scroll, and going back lands where you were', async () => {
    const app = await packs.open(setup);
    const sales = {};
    for (let i = 0; i < 400; i++) {
      const date = new Date(Date.UTC(2026, 11, 22) - i * 864e5).toISOString().slice(0, 10);
      sales[`s${i}`] = { id: `s${i}`, date, channelId: 'ebay', items: [{ id: 'a', productId: 'none', unit: 'item', qty: 1, total: 100 + i }], fees: 0, shipping: 0, createdAt: 1, updatedAt: 1 };
    }
    await app.load({ sales });
    await app.go('/sales');
    const rows = app.page.locator('.list-row');
    await rows.first().waitFor();
    assert.equal(await rows.count(), 120);
    await until(async () => {
      await app.page.mouse.wheel(0, 4000);
      assert.ok((await rows.count()) >= 360);
    });
    const row = rows.nth(300);
    await row.scrollIntoViewIfNeeded();
    const at = await app.page.evaluate(() => scrollY);
    await row.click();
    await app.sees('How it adds up');
    await app.page.locator('.back').click();
    await rows.first().waitFor();
    await until(async () => assert.ok(Math.abs((await app.page.evaluate(() => scrollY)) - at) < 5));
    await app.done();
  });

  test('Home Screen shortcuts open the right form', async () => {
    for (const [path, title] of [['new/sale', 'New sale'], ['new/order', 'New order'], ['scan', 'Scan']]) {
      const app = await packs.open({ ...setup, base: `${packs.url}#/${path}` });
      await app.sheet.getByRole('heading', { name: title, exact: true }).waitFor();
      await app.press('Cancel');
      await app.closed();
      assert.equal(new URL(app.page.url()).hash, '#/');
      await app.done();
    }
  });

  /** What sticks out to the right of the window. */
  const tooWide = (page) =>
    page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      const inside = (el) => {
        for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
        return false;
      };
      const over = [...document.querySelectorAll('body *')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > wide + 1 && !inside(el));
      return over
        .filter((el) => !over.some((other) => el !== other && el.contains(other)))
        .slice(0, 3)
        .map((el) => `${el.tagName}.${el.className.baseVal ?? el.className}`);
    });
  /** Amounts that are cut in half by the end of a line, like $1,234.5 with a lonely 0 below it. */
  const cutAmounts = (page, where) =>
    page.evaluate((selector) => {
      const cut = [];
      const range = document.createRange();
      for (const root of document.querySelectorAll(selector)) {
        const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let text = words.nextNode(); text; text = words.nextNode()) {
          if (text.parentElement.closest('.hidden-text')) continue;
          for (const m of text.data.matchAll(/[+\u2212]?\$?\d[\d,.]*%?/g)) {
            range.setStart(text, m.index);
            range.setEnd(text, m.index + m[0].length);
            const tops = [...range.getClientRects()].filter((box) => box.width > 0.5).map((box) => box.top);
            if (Math.max(...tops) - Math.min(...tops) > 4) cut.push(`${m[0]} is cut in half`);
          }
        }
      }
      return cut.slice(0, 3);
    }, where);
  const fits = async (app, wholeAmounts = '.stats') => {
    const pages = ['/', '/orders', '/sales', '/stock', '/restock', '/data', '/data/products', '/data/reports', '/data/history', '/settings', '/more', '/orders/o', '/sales/s', '/stock/p'];
    const wrong = [];
    for (const width of [320, 390, 768, 1000, 1185, 1280, 1680]) {
      await app.page.setViewportSize({ width, height: 850 });
      for (const path of pages) {
        await app.go(path);
        await until(async () => assert.equal(await app.page.evaluate(() => location.hash.slice(1)), path));
        await app.page.waitForTimeout(40);
        let found = await tooWide(app.page);
        // A chart measures itself again after the window changes, so give it a moment.
        for (let i = 0; found.length && i < 10; i++) {
          await app.page.waitForTimeout(100);
          found = await tooWide(app.page);
        }
        found.push(...(await cutAmounts(app.page, wholeAmounts)));
        if (found.length) wrong.push(`${width} ${path}: ${found}`);
      }
    }
    assert.deepEqual(wrong, []);
    await app.done();
  };
  test('every screen fits, from a small phone to a wide desktop', async () => {
    const app = await packs.open(setup);
    await app.press('Look around with example data');
    await app.sees('Next up');
    await fits(app, '#app');
  });
  test('every screen fits with nothing in it yet', async () => fits(await packs.open(setup)));
  test('every screen fits with names and numbers that are far too long', async () => {
    const app = await packs.open(setup);
    const made = { createdAt: 1, updatedAt: 1 };
    const name = `Superlongnamewithoutanyspacesbecausesomeonetypeditlikethat ${'Premium Collection '.repeat(6)}`;
    const item = { id: 'i', productId: 'p', qty: 1234567, total: 98765432.1 };
    await app.load({
      products: { p: { id: 'p', name, set: '', type: 'booster-bundle', packs: 6, aliases: [], ...made } },
      channels: { c: { id: 'c', name, kind: 'other', feePct: 1, feeFixed: 0, unit: 'item', holds: true, order: 9, ...made } },
      orders: { o: { id: 'o', date: '2026-12-01', supplier: name, number: 'N'.repeat(80), items: [item], shipping: 1, tax: 0, discount: 0, other: 0, arrived: true, arrivedOn: '2026-12-02', files: [], notes: 'n'.repeat(300), ...made } },
      sales: { s: { id: 's', date: '2026-12-20', channelId: 'c', items: [{ ...item, unit: 'item', qty: 1000 }], fees: 1, shipping: 1, number: 'N'.repeat(80), buyer: 'b'.repeat(80), notes: 'n'.repeat(300), ...made } },
      moves: { m: { id: 'm', date: '2026-12-03', productId: 'p', qty: 5000, unit: 'item', from: 'home', to: 'c', ...made } },
      restocks: { p: { id: 'p', date: '2027-01-01', everyDays: 14, limit: 999999, supplier: name, note: 'n'.repeat(300), ...made } },
    });
    await fits(app);
  });

  test('forms fit a small phone, with text big enough that it never zooms in', async () => {
    const app = await packs.open(setup);
    await app.press('Look around with example data');
    await app.sees('Next up');
    await app.page.setViewportSize({ width: 320, height: 640 });
    const wrong = [];
    const forms = ['Log a sale', 'Add an order', 'Scan a receipt or screenshot', 'Count vending machine'];
    for (const name of forms) {
      await plus(app);
      await app.sheet.locator('.add-row').getByText(name, { exact: true }).click();
      await app.sheet.locator('.sheet-foot, .scan').first().waitFor();
      const found = await app.sheet.evaluate((sheet) => {
        const out = [];
        const scroll = sheet.querySelector('.sheet-scroll');
        if (scroll.scrollWidth > scroll.clientWidth) out.push(`scrolls sideways by ${scroll.scrollWidth - scroll.clientWidth}`);
        for (const el of sheet.querySelectorAll('input:not([type=radio], [type=checkbox], [type=file]), select, textarea')) {
          if (el.checkVisibility() && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`small text in ${el.id || el.name || el.className}`);
        }
        for (const el of sheet.querySelectorAll('button, a')) {
          const box = el.getBoundingClientRect();
          if (el.checkVisibility() && box.right > innerWidth + 1) out.push(`${el.textContent} sticks out`);
        }
        return out;
      });
      if (found.length) wrong.push(`${name}: ${found}`);
      await app.sheet.locator('.sheet-head button').first().click();
      await app.closed();
    }
    assert.deepEqual(wrong, []);
    await app.done();
  });
});
