// Starts Packs: the frame around every screen, shortcuts, and paste or drop anywhere.

import { html, render, useEffect, useLayoutEffect, useRef, useState } from '../lib/preact.js';
import { tidy } from './files.js';
import { canRead } from './read/index.js';
import { load, snapshot, useApp } from './store.js';
import { readCode, startSync, useSync } from './sync.js';
import { go, href, useRoute } from './ui/nav.js';
import { Icon, Mark, cx, useWide } from './ui/parts.js';
import { fileFrom } from './ui/receipt.js';
import { Sheet, Sheets, Toasts, openSheet, sheetIsOpen, toast } from './ui/sheet.js';
import { PageHead } from './views/common.js';
import { Data } from './views/data.js';
import { openOrder } from './views/order-form.js';
import { Orders } from './views/orders.js';
import { Overview } from './views/overview.js';
import { Restock, restockList } from './views/restock.js';
import { openSale } from './views/sale-form.js';
import { Sales } from './views/sales.js';
import { openScan } from './views/scan.js';
import { Settings, askToConnect, leaveExample, syncText } from './views/settings.js';
import { Stock } from './views/stock.js';
import { openCount } from './views/stock-forms.js';

const PAGES = [
  { id: 'overview', path: '/', label: 'Overview', view: Overview },
  { id: 'orders', path: '/orders', label: 'Orders', view: Orders },
  { id: 'sales', path: '/sales', label: 'Sales', view: Sales },
  { id: 'stock', path: '/stock', label: 'Stock', view: Stock },
  { id: 'restock', path: '/restock', label: 'Restock', view: Restock },
  { id: 'data', path: '/data', label: 'Data', view: Data },
];

const readyCount = (app) => restockList(app).filter((r) => r.date && r.days <= 0).length;

function SyncLine() {
  const app = useApp();
  const sync = useSync();
  const on = !!app.settings.sync;
  const icon = !on || sync.state === 'offline' ? 'offline' : sync.state === 'error' ? 'trouble' : 'cloud';
  return html`<a class=${cx('sync-line', sync.state === 'error' && 'bad')} href=${href('/settings')} title=${sync.message || undefined}><${Icon} name=${icon} size=${16} />${app.demo ? 'Example data' : syncText(sync, on)}</a>`;
}

function Sidebar({ page }) {
  const app = useApp();
  const ready = readyCount(app);
  return html`<nav class="sidebar" aria-label="Main">
    <a class="brand" href=${href('/')}><${Mark} size=${26} /><span>Packs</span></a>
    ${PAGES.map(
      (p) => html`<a key=${p.id} class=${cx('nav', page === p.id && 'on')} href=${href(p.path)} aria-current=${page === p.id ? 'page' : undefined}>
        <${Icon} name=${p.id} size=${19} />${p.label}${p.id === 'restock' && ready > 0 && html`<b aria-label=${`${ready} ready to order`}>${ready}</b>`}</a>`,
    )}
    <span class="grow"></span>
    <a class=${cx('nav', page === 'settings' && 'on')} href=${href('/settings')} aria-current=${page === 'settings' ? 'page' : undefined}><${Icon} name="settings" size=${19} />Settings</a>
    <${SyncLine} />
  </nav>`;
}

/* ---------- phone ---------- */

function openAdd() {
  const Add = ({ close }) => {
    const { channels, demo } = snapshot();
    const machine = channels.find((c) => c.holds);
    const pick = (f) => () => {
      close();
      f();
    };
    const row = (icon, title, sub, f) => html`<button type="button" class="add-row" onClick=${pick(f)}><span class="round-icon"><${Icon} name=${icon} size=${21} /></span><span><strong>${title}</strong><small>${sub}</small></span></button>`;
    return html`<${Sheet} title="Add" size="s">
      <div class="add-list">
        ${row('sales', 'Log a sale', 'What sold, where and for how much', openSale)}
        ${row('orders', 'Add an order', 'What you bought', openOrder)}
        ${row('scan', 'Scan a receipt or screenshot', 'Packs fills it in for you', () => openScan())}
        ${machine && html`${row('count', `Count ${machine.name.toLowerCase()}`, 'Type what\u2019s left to log what sold', () => openCount(machine.id))}`}
      </div>
      ${demo && html`<p class="sheet-text quiet">You\u2019re looking at example data, so nothing gets saved.</p>`}
    <//>`;
  };
  openSheet((close) => html`<${Add} close=${close} />`);
}

function TabBar({ page }) {
  const app = useApp();
  const tabs = [...PAGES.slice(0, 4), { id: 'more', path: '/more', label: 'More' }];
  const active = ['restock', 'data', 'settings'].includes(page) ? 'more' : page;
  const ready = readyCount(app);
  return html`<div class="tab-area">
    <nav class="tab-bar" aria-label="Main">
      ${tabs.map(
        (t) => html`<a key=${t.id} class=${active === t.id ? 'on' : ''} href=${href(t.path)} aria-current=${active === t.id ? 'page' : undefined}
          onClick=${(e) => {
            // Tapping the tab you're already on goes back to the top, like in an app.
            if (location.hash === href(t.path) || (t.path === '/' && !location.hash)) {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}><${Icon} name=${t.id} size=${23} />${t.label}${t.id === 'more' && ready > 0 && html`<i class="badge" aria-label=${`${ready} ready to order`}></i>`}</a>`,
      )}
    </nav>
    <button type="button" class="add-btn" aria-label="Add a sale or order" onClick=${openAdd}><${Icon} name="plus" size=${26} stroke=${2.2} /></button>
  </div>`;
}

function More() {
  const app = useApp();
  const sync = useSync();
  const ready = readyCount(app);
  const row = (path, icon, label, sub) => html`<a class="row row-link big" href=${href(path)}><${Icon} name=${icon} size=${22} /><span>${label}</span>${sub && html`<small>${sub}</small>`}<${Icon} name="right" size=${18} /></a>`;
  return html`<div class="page"><${PageHead} title="More" />
    <div class="group">
      ${row('/restock', 'restock', 'Restock', ready ? `${ready} ready` : '')}
      ${row('/data', 'data', 'Data')}
      ${row('/settings', 'settings', 'Settings')}
    </div>
    <p class="group-foot">${app.demo ? 'You\u2019re looking at example data.' : syncText(sync, !!app.settings.sync)}</p>
  </div>`;
}

/* ---------- the frame ---------- */

function DropHint() {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  // Listens from the very first picture on, so a quick key press or paste is never missed.
  useLayoutEffect(() => {
    const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const on = {
      dragenter: (e) => {
        if (!files(e) || sheetIsOpen()) return;
        depth.current++;
        setOver(true);
      },
      dragleave: () => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      },
      dragover: (e) => files(e) && e.preventDefault(),
      drop: (e) => {
        if (!files(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        if (sheetIsOpen()) return;
        const file = fileFrom(e.dataTransfer);
        if (file) openScan(file);
        else toast('Use a photo, a screenshot or a PDF');
      },
      paste: (e) => {
        if (sheetIsOpen()) return;
        const file = fileFrom(e.clipboardData);
        if (file && canRead(file)) {
          e.preventDefault();
          openScan(file);
        }
      },
      keydown: (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sheetIsOpen() || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
        const key = e.key.toLowerCase();
        const act = { n: () => openOrder(), s: () => openSale(), '/': () => document.querySelector('[data-search]')?.focus() }[key];
        if (!act) return;
        e.preventDefault();
        act();
      },
    };
    for (const [name, f] of Object.entries(on)) window.addEventListener(name, f);
    return () => {
      for (const [name, f] of Object.entries(on)) window.removeEventListener(name, f);
    };
  }, []);
  return over && html`<div class="drop-hint"><div><${Icon} name="scan" size=${44} stroke=${1.2} /><strong>Drop it here</strong><p>Packs works out if it\u2019s an order or a sale.</p></div></div>`;
}

function App() {
  const app = useApp();
  const wide = useWide();
  const { page, id, path } = useRoute();
  const main = useRef();
  const scrolls = useRef({});

  // Links like #/new/sale open a form, for Home Screen shortcuts.
  useEffect(() => {
    const act = { '/new/sale': () => openSale(), '/new/order': () => openOrder(), '/scan': () => openScan() }[path];
    if (!act) return;
    go('/', { replace: true });
    if (!sheetIsOpen()) act();
  }, [path]);

  // Lists stay where you left them; everything else opens at the top.
  const before = useRef(path);
  useEffect(() => {
    const save = () => (scrolls.current[before.current] = window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);
  useLayoutEffect(() => {
    if (before.current === path) return;
    const fromDetail = before.current.startsWith(`${path}/`);
    before.current = path;
    if (!wide || !id) window.scrollTo(0, fromDetail ? scrolls.current[path] || 0 : 0);
  }, [path]);

  const found = PAGES.find((p) => p.id === page);
  const View = found?.view || (page === 'settings' ? Settings : page === 'more' ? More : Overview);
  return html`<div class=${cx('app', wide ? 'app-wide' : 'app-phone')}>
      <a class="skip" href="#main" onClick=${(e) => {
        e.preventDefault();
        main.current.focus();
      }}>Skip to content</a>
      ${wide && html`<${Sidebar} page=${found ? page : page === 'settings' ? 'settings' : 'overview'} />`}
      <main id="main" ref=${main} tabindex="-1">
        ${app.problem && html`<div class="banner banner-bad" role="alert"><${Icon} name="warning" size=${22} /><span>${app.problem}</span></div>`}
        ${app.demo && html`<div class="demo-bar"><span>You\u2019re looking at example data.</span><button type="button" class="link" onClick=${leaveExample}>Leave</button></div>`}
        <${View} key=${page} id=${id} />
      </main>
      ${!wide && html`<${TabBar} page=${page} />`}
    </div>
    <${Sheets} />
    <${Toasts} />
    <${DropHint} />`;
}

/* ---------- start ---------- */

// A link from "Add another device". Take the key out of the address bar straight away.
let code = null;
if (location.hash.startsWith('#connect=')) {
  code = readCode(location.hash);
  history.replaceState(null, '', `${location.pathname}#/`);
  if (!code) setTimeout(() => toast('That code didn\u2019t work. Copy it again from your other device.'), 500);
}

await load();
render(html`<${App} />`, document.getElementById('app'));
startSync();
if (code) askToConnect(code);
// Receipts are only cleaned up when it is certain which ones are in use.
const { state, problem } = snapshot();
if (!problem) setTimeout(() => tidy(state).catch(() => {}), 15_000);

if ('serviceWorker' in navigator && !/^(localhost|127\.)/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

