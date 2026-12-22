// Opens Packs in a real browser for the tests, with short names for the things people do.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { serve } from '../../tools/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const DESK = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

export async function launch({ root, host = 'localhost' } = {}) {
  const server = await serve(0, '/packs/', root);
  const { port } = server.address();
  const url = `http://${host}:${port}/packs/`;
  const browser = await chromium.launch();
  return {
    url,
    browser,
    server,
    async open(options = {}) {
      const { phone, github, moving, now, base = url, ...rest } = options;
      const context = await browser.newContext({
        ...(phone ? PHONE : DESK),
        reducedMotion: moving ? 'no-preference' : 'reduce',
        acceptDownloads: true,
        ...rest,
      });
      context.setDefaultTimeout(5000);
      const problems = [];
      // Nothing may leave the site except calls to GitHub, and those go to the stand-in.
      await context.route((u) => !u.href.startsWith(new URL(url).origin) && !/^(blob|data):/.test(u.protocol), (route) => {
        problems.push(`asked for ${route.request().url()}`);
        return route.abort();
      });
      if (github) await github.attach(context);
      const page = await context.newPage();
      if (now) await page.clock.setFixedTime(new Date(now));
      const app = new App(page, base, problems, context);
      await page.goto(base);
      await page.locator('#app > *').first().waitFor();
      return app;
    },
    async stop() {
      await browser.close();
      server.closeAllConnections?.();
      server.close();
    },
  };
}

export class App {
  constructor(page, url, problems, context) {
    Object.assign(this, { page, url, problems, context });
    page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
    page.on('console', (m) => {
      // The browser itself notes failed requests; those are checked on screen instead.
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
  }

  /** The open form, or the page when no form is open. */
  async front() {
    const sheets = this.page.locator('dialog[open]:not([inert])');
    return (await sheets.count()) ? sheets.last() : this.page.locator('#app');
  }
  get sheet() {
    return this.page.locator('dialog[open]:not([inert])').last();
  }
  get main() {
    return this.page.locator('main');
  }

  async go(path) {
    await this.page.evaluate((p) => (location.hash = p), path);
  }
  async press(name, { exact = true } = {}) {
    await (await this.front()).getByRole('button', { name, exact }).first().click();
  }
  /** Picks one of a row of choices. */
  async pick(name) {
    await (await this.front()).getByRole('radio', { name, exact: true }).first().click();
  }
  /** Finds a field by its label. Money fields also have a $ in their label. */
  async field(label) {
    const words = label instanceof RegExp ? label : new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\$?$`);
    return (await this.front()).getByLabel(words).first();
  }
  async type(label, value) {
    const field = await this.field(label);
    await field.fill(String(value));
  }
  async value(label) {
    return (await this.field(label)).inputValue();
  }
  async choose(label, option) {
    await (await this.field(label)).selectOption({ label: option });
  }
  /** Fills one product line of an order. */
  async line(n, name, qty, total) {
    const item = this.sheet.locator('.item').nth(n);
    await item.getByRole('combobox').click();
    await item.getByRole('combobox').fill(name);
    await item.getByRole('option').first().click();
    await item.getByLabel('How many').fill(String(qty));
    if (total !== undefined) await item.getByLabel(/^Total/).fill(String(total));
  }
  async attach(file) {
    const input = this.sheet.locator('input[type=file]').first();
    await input.setInputFiles({ name: `${file.name}.${file.type.split('/')[1]}`, mimeType: file.type, buffer: file.bytes });
  }
  /** Waits for this short message at the bottom. */
  async says(text) {
    await this.page.locator('.toast').getByText(text).waitFor();
  }
  async sees(text, where) {
    const place = where ? this.page.locator(where) : await this.front();
    await place.getByText(text).first().waitFor();
  }
  /** Waits until a receipt or screenshot has been read. That takes longer when many browsers are busy at once. */
  async filledIn(what = 'receipt') {
    await this.sheet.getByText(`Filled in from your ${what}. Give it a quick check.`).waitFor({ timeout: 20_000 });
  }
  async text(where = 'main') {
    return (await this.page.locator(where).first().innerText()).replace(/\s+/g, ' ');
  }
  async closed() {
    await this.page.locator('dialog[open]').waitFor({ state: 'detached' });
  }
  /** Everything saved in this browser. */
  saved(key = 'state') {
    return this.page.evaluate(
      (k) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('packs', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction('kv').objectStore('kv').get(k);
            get.onsuccess = () => {
              open.result.close();
              resolve(get.result);
            };
          };
        }),
      key,
    );
  }
  /** Puts data straight into this browser, then opens the site again. */
  async load(state) {
    await this.page.evaluate(
      (data) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('packs', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const change = open.result.transaction('kv', 'readwrite');
            change.objectStore('kv').put(data, 'state');
            change.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
      state,
    );
    await this.page.reload();
    await this.page.locator('main').waitFor();
  }
  /** The receipts stored in this browser. */
  files() {
    return this.page.evaluate(
      () =>
        new Promise((resolve) => {
          const open = indexedDB.open('packs', 1);
          open.onsuccess = () => {
            const all = open.result.transaction('files').objectStore('files').getAll();
            all.onsuccess = () => {
              open.result.close();
              resolve(all.result.map(({ blob: _blob, ...note }) => note));
            };
          };
        }),
    );
  }
  putFiles(list) {
    return this.page.evaluate(
      (files) =>
        new Promise((resolve) => {
          const open = indexedDB.open('packs', 1);
          open.onsuccess = () => {
            const change = open.result.transaction('files', 'readwrite');
            for (const f of files) change.objectStore('files').put({ ...f, blob: new Blob([f.name]) });
            change.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
      list,
    );
  }
  async list(name) {
    const state = await this.saved();
    return Object.values(state?.[name] || {}).filter((r) => !r.deleted);
  }
  async done() {
    const { problems } = this;
    await this.context.close();
    assert.deepEqual(problems, []);
  }
}

/** Tries again until `check` stops failing. */
export async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((r) => setTimeout(r, 40));
    }
  }
}
