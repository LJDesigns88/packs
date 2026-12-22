// The first screen: how you're doing, what's next, and what just happened.

import { html, useMemo, useState } from '../../lib/preact.js';
import { stockText, typeOf } from '../core/catalog.js';
import { addDays, daysBetween, friendlyDate, longDate, money, plural, shortDate, sum } from '../core/format.js';
import { RANGES, facts, pick, rangeDates, timeline, totals } from '../core/stats.js';
import { setSettings, useApp } from '../store.js';
import { go, href } from '../ui/nav.js';
import { LineChart } from '../ui/charts.js';
import { Button, Icon, Profit, Segmented, Stat, Tile, useWide } from '../ui/parts.js';
import { PageHead, productOf, titleOf } from './common.js';
import { openOrder } from './order-form.js';
import { etaText, markArrived } from './orders.js';
import { restockList } from './restock.js';
import { SaleRow } from './sales.js';
import { openSale } from './sale-form.js';
import { tryExample } from './settings.js';

const BEFORE = { '30d': 'the 30 days before', '90d': 'the 90 days before', '6m': 'the 6 months before', '1y': 'the year before' };

const firstDate = (app) => [...app.orders, ...app.sales].reduce((min, r) => (r.date < min ? r.date : min), app.today);

function Hero({ app }) {
  const first = firstDate(app);
  const range = app.settings.range || (daysBetween(first, app.today) < 45 ? '30d' : '90d');
  const [at, setAt] = useState(null);
  const all = useMemo(() => facts(app.state, app.derived), [app.version]);
  const { from, to } = rangeDates(range, app.today, first);
  const now = totals(pick(all, { from, to }));
  const points = useMemo(() => timeline(all, from, to).map((p) => ({ ...p, label: shortDate(p.date, app.today) })), [all, from, to]);
  const days = daysBetween(from, to) + 1;
  const before = range !== 'all' && first < from ? totals(pick(all, { from: addDays(from, -days), to: addDays(from, -1) })) : null;
  const change = before && (before.sales || before.revenue) ? now.profit - before.profit : null;
  const spot = at === null ? null : points[at];
  const value = spot ? spot.value : now.profit;
  const color = value < -0.004 ? 'var(--c-red)' : 'var(--c-green)';

  return html`<section class="hero">
    <div class="hero-top">
      <div>
        <p class="hero-label">${spot ? `Profit through ${longDate(spot.date)}` : 'Profit'}</p>
        <p class="hero-number">${money(value)}</p>
        <p class="hero-sub">
          ${spot
            ? spot.change ? html`<${Profit} value=${spot.change} /> that day` : 'No sales that day'
            : html`${money(now.revenue)} in sales${change !== null && Math.abs(change) >= 0.01 && html`, <${Profit} value=${change} /> vs. ${BEFORE[range]}`}`}
        </p>
      </div>
      <${Segmented} label="Time range" value=${range} options=${RANGES} onChange=${(id) => setSettings({ range: id })} />
    </div>
    <${LineChart} bare points=${points} height=${210} color=${color} onPick=${setAt} summary=${`Profit over ${RANGES.find((r) => r.id === range).name.toLowerCase()}: ${money(now.profit)}`} />
    <div class="stats">
      <${Stat} label="Sales" value=${money(now.revenue)} sub=${plural(now.sales, 'sale')} onClick=${() => go('/sales')} />
      <${Stat} label="Paid for orders" value=${money(now.spent)} sub=${plural(now.orders, 'order')} onClick=${() => go('/orders')} />
      <${Stat} label="In stock now" value=${money(sum(Object.values(app.derived.products), (p) => p.stockCost))} sub="At what you paid" onClick=${() => go('/stock')} />
      <${Stat} label="On the way" value=${money(sum(Object.values(app.derived.products), (p) => p.onTheWayCost))} sub=${plural(app.orders.filter((o) => !o.arrived).length, 'order')} onClick=${() => go('/restock')} />
    </div>
  </section>`;
}

/** Things worth doing soon, most urgent first. */
function todo(app) {
  const out = [];
  const products = app.products.map((p) => app.derived.products[p.id]);
  for (const p of products) {
    if (p.short > 0) out.push({ key: `short-${p.id}`, icon: 'warning', rank: 0, title: `${plural(p.short, 'pack')} of ${p.product.name} sold without an order`, sub: 'Add the order to get the right profit', act: 'Add order', on: () => openOrder({ product: p.product }) });
  }
  for (const r of restockList(app)) {
    if (!r.date) continue;
    if (r.days <= 0) out.push({ key: `now-${r.product.id}`, icon: 'restock', rank: 1, title: `You can order ${r.product.name}`, sub: [r.rule.limit && `Limit ${r.rule.limit}`, r.rule.supplier].filter(Boolean).join(' \u00b7 ') || 'Ready now', act: 'Order', on: () => openOrder({ product: r.product, qty: r.rule.limit || r.info.lastOrder?.qty || 1, supplier: r.rule.supplier || r.info.lastOrder?.supplier }) });
    else if (r.days <= 21) out.push({ key: `soon-${r.product.id}`, icon: 'restock', rank: 3 + r.days, title: `Order ${r.product.name} again`, sub: `${friendlyDate(r.date, app.today)}, in ${plural(r.days, 'day')}`, path: '/restock' });
  }
  for (const o of app.orders.filter((x) => !x.arrived)) {
    const late = o.eta && o.eta < app.today;
    out.push({ key: `eta-${o.id}`, icon: 'truck', rank: late ? 2 : o.eta ? 3 + daysBetween(app.today, o.eta) : 12, title: titleOf(o.items, app.state), sub: etaText(o, app.today), act: 'Arrived', on: () => markArrived(o), path: `/orders/${o.id}` });
  }
  for (const p of products) {
    if (p.runsOutOn && p.onHand > 0) {
      const days = daysBetween(app.today, p.runsOutOn);
      if (days <= 10) out.push({ key: `low-${p.id}`, icon: 'stock', rank: 4 + days, title: `${p.product.name} is running low`, sub: `${stockText(p.onHand, p.product)} left, about ${plural(Math.max(1, days), 'day')} at this pace`, path: `/stock/${p.id}` });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 6);
}

const TodoRow = ({ item }) => {
  const inside = html`<span class="round-icon"><${Icon} name=${item.icon} size=${18} /></span><span class="list-main"><strong>${item.title}</strong><small>${item.sub}</small></span>`;
  return html`<div class="order-line">
    ${item.path ? html`<a class="todo-link" href=${href(item.path)}>${inside}</a>` : html`<div class="todo-link">${inside}</div>`}
    ${item.act ? html`<${Button} size="s" onClick=${item.on}>${item.act}<//>` : html`<${Icon} name="right" size=${18} />`}
  </div>`;
};

function Recent({ app }) {
  const items = [...app.sales.slice(0, 7).map((r) => ({ kind: 'sale', r })), ...app.orders.slice(0, 7).map((r) => ({ kind: 'order', r }))]
    .sort((a, b) => (a.r.date < b.r.date ? 1 : a.r.date > b.r.date ? -1 : (b.r.createdAt || 0) - (a.r.createdAt || 0)))
    .slice(0, 7);
  return html`<section class="card list-card"><header><h2>Recent</h2></header>
    ${items.map(({ kind, r }) =>
      kind === 'sale'
        ? html`<${SaleRow} key=${r.id} sale=${r} app=${app} withDate />`
        : html`<a class="list-row" key=${r.id} href=${href(`/orders/${r.id}`)}>
            <${Tile} product=${productOf(app.state, r.items[0]?.productId)} />
            <span class="list-main"><strong>${titleOf(r.items, app.state)}</strong><small>${['Order', plural(app.derived.orders[r.id].units, 'item'), friendlyDate(r.date, app.today)].join(' \u00b7 ')}</small></span>
            <span class="list-end"><b>${money(-app.derived.orders[r.id].total)}</b><small>${r.arrived ? 'Arrived' : 'On the way'}</small></span>
          </a>`,
    )}
  </section>`;
}

/** What you clear on one of each product, from what you really paid and what it really sold for. */
function Each({ app }) {
  const rows = app.products
    .map((product) => ({ product, sold: app.derived.products[product.id].sale.item }))
    .filter(({ sold }) => sold?.profitEach != null)
    .sort((a, b) => b.sold.profitEach - a.sold.profitEach)
    .slice(0, 4);
  if (!rows.length) return null;
  return html`<section class="card list-card"><header><h2>What you make on each</h2></header>
    ${rows.map(
      ({ product, sold }) => html`<a class="list-row" key=${product.id} href=${href(`/stock/${product.id}`)}>
        <${Tile} product=${product} />
        <span class="list-main"><strong>${product.name}</strong><small>Cost ${money(sold.costEach)}, sold for ${money(sold.total / sold.qty)}</small></span>
        <span class="list-end"><b><${Profit} value=${sold.profitEach} /></b><small>per ${typeOf(product).one}</small></span>
      </a>`,
    )}
  </section>`;
}

const Welcome = () => html`<div class="welcome">
  <h1>Track every pack,<br />from order to profit.</h1>
  <p>Drop in a receipt and Packs fills in the order. Log a sale and it works out what you made.</p>
  <div class="button-row center">
    <${Button} kind="blue" size="l" onClick=${() => openOrder()}>Add your first order<//>
    <${Button} size="l" onClick=${() => openSale()}>Log a sale<//>
  </div>
  <button type="button" class="link" onClick=${tryExample}>Look around with example data</button>
</div>`;

export function Overview() {
  const app = useApp();
  const wide = useWide();
  if (app.isEmpty) return html`<div class="page page-welcome"><${Welcome} /></div>`;
  const next = todo(app);
  const lonely = !app.settings.sync && !app.demo && (app.settings.syncLater || 0) < Date.now();
  return html`<div class="page">
    <${PageHead} title="Overview" />
    ${!wide && html`<div class="quick"><${Button} kind="blue" size="l" onClick=${() => openSale()}>Log a sale<//><${Button} size="l" onClick=${() => openOrder()}>Add an order<//></div>`}
    <${Hero} app=${app} />
    ${lonely &&
    html`<div class="banner"><${Icon} name="offline" size=${22} /><span><strong>Your data is only on this device</strong><small>Turn on sync to back it up and use it on your phone too.</small></span>
      <${Button} onClick=${() => go('/settings')}>Set up<//><button type="button" class="link" onClick=${() => setSettings({ syncLater: Date.now() + 14 * 864e5 })}>Later</button></div>`}
    <div class="columns">
      <div class="column">
        <section class="card list-card"><header><h2>Next up</h2></header>
          ${next.length ? next.map((i) => html`<${TodoRow} key=${i.key} item=${i} />`) : html`<p class="quiet pad">Nothing to do right now.</p>`}
        </section>
        <${Each} app=${app} />
      </div>
      <${Recent} app=${app} />
    </div>
  </div>`;
}
