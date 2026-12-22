// What you have, where it is, and how each product is doing.

import { html, useState } from '../../lib/preact.js';
import { normalize, stockText, typeOf } from '../core/catalog.js';
import { HOME, KEPT, LOST } from '../core/engine.js';
import { friendlyDate, money, percent, plural, shortDate, sum } from '../core/format.js';
import { commit, useApp } from '../store.js';
import { href } from '../ui/nav.js';
import { BarList, ChartCard, LineChart } from '../ui/charts.js';
import { Button, Empty, Icon, Line, Profit, SearchField, Status, Tile, cx, useWide } from '../ui/parts.js';
import { toast } from '../ui/sheet.js';
import { Split, countOf } from './common.js';
import { openOrder } from './order-form.js';
import { openProduct } from './product-form.js';
import { channelName } from './sales.js';
import { openSale } from './sale-form.js';
import { openCount, openMove, placeName } from './stock-forms.js';

export const isActive = (info) => info.boughtPacks > 0 || info.soldPacks > 0;

function StockRow({ info, app, selected }) {
  const { product } = info;
  const away = Object.entries(info.places).filter(([id, n]) => id !== HOME && n > 0);
  const where = away.length
    ? away.map(([id, n]) => `${product.packs > 1 ? plural(n, 'pack') : n} in ${placeName(id, app.state.channels).toLowerCase()}`).join(', ')
    : info.trueEach !== null ? `Cost you ${money(info.trueEach)} each` : '';
  // "12 bundles," and "4 packs" can go on two lines, but a number stays with its word.
  const coming = info.onTheWay % product.packs ? stockText(info.onTheWay, product) : info.onTheWay / product.packs;
  const amount = (info.onHand ? stockText(info.onHand, product) : 'None left').replace(/(\d|None) /g, '$1\u00a0');
  return html`<a class=${cx('list-row', selected && 'selected')} href=${href(`/stock/${product.id}`)} aria-current=${selected || undefined}>
    <${Tile} product=${product} />
    <span class="list-main"><strong>${product.name}</strong><small>${where}</small></span>
    <span class="list-end">
      <b class=${cx('amount', !info.onHand && 'faint')}>${amount}</b>
      <small>${info.onTheWay > 0 ? html`<${Status} tone="wait">${coming} coming<//>` : info.short ? html`<${Status} tone="warn">Check orders<//>` : info.onHand ? money(info.stockCost) : ''}</small>
    </span>
  </a>`;
}

/** What you paid against what it sold for, over time. */
function priceHistory(app, product) {
  const points = [];
  for (const sale of [...app.sales].reverse()) {
    for (const item of app.derived.sales[sale.id].items) {
      if (item.productId !== product.id || !item.qty || (item.unit === 'pack' && product.packs > 1)) continue;
      const last = points[points.length - 1];
      const cost = item.costKnown ? item.costEach : null;
      if (last?.date === sale.date) {
        last.value = (last.value * last.n + item.total) / (last.n + item.qty);
        if (cost !== null) last.cost = (last.cost * last.n + item.cost) / (last.n + item.qty);
        last.n += item.qty;
      } else points.push({ date: sale.date, label: shortDate(sale.date, app.today), value: item.total / item.qty, cost, n: item.qty });
    }
  }
  return points;
}

function historyOf(app, product) {
  const out = [];
  for (const o of app.orders) {
    const qty = sum(o.items.filter((i) => i.productId === product.id), (i) => i.qty);
    if (qty) out.push({ id: o.id, date: o.date, at: o.createdAt, icon: 'orders', path: `/orders/${o.id}`, title: `Bought ${qty}`, sub: o.supplier, value: money(sum(app.derived.orders[o.id].lines.filter((l) => l.productId === product.id), (l) => l.trueTotal)) });
  }
  for (const s of app.sales) {
    for (const i of app.derived.sales[s.id].items.filter((x) => x.productId === product.id)) {
      out.push({ id: s.id + i.id, date: s.date, at: s.createdAt, icon: 'sales', path: `/sales/${s.id}`, title: `Sold ${countOf(i, product)}`, sub: channelName(app.state, s.channelId), value: html`<${Profit} value=${i.profit} />` });
    }
  }
  for (const m of app.moves.filter((x) => x.productId === product.id)) {
    const title = m.to === KEPT ? 'Kept' : m.to === LOST ? 'Lost' : 'Moved';
    out.push({ id: m.id, date: m.date, at: m.createdAt, icon: 'move', move: m, title: `${title} ${countOf(m, product)}`, sub: m.to === KEPT || m.to === LOST ? placeName(m.from, app.state.channels) : `${placeName(m.from, app.state.channels)} to ${placeName(m.to, app.state.channels).toLowerCase()}` });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0)));
}

function ProductDetail({ info, app }) {
  const { product } = info;
  const [all, setAll] = useState(false);
  const places = Object.entries(info.places).filter(([, n]) => n > 0);
  const holders = app.channels.filter((c) => c.holds);
  const points = priceHistory(app, product);
  const history = historyOf(app, product);
  const one = typeOf(product).one;
  const byPlace = Object.entries(info.byChannel)
    .filter(([, c]) => c.profitPerItem !== null)
    .map(([id, c]) => ({ key: id, label: channelName(app.state, id), value: c.profitPerItem, sub: `${stockText(c.packs, product)} sold, ${money(c.profit)} profit in total` }))
    .sort((a, b) => b.value - a.value);
  const removeMove = (m) => toast('Move removed', { action: 'Undo', onAction: commit([['moves', { id: m.id, deleted: true }]]) });
  const sold = info.sale.item;
  const loose = product.packs > 1 ? info.sale.pack : null;
  const known = info.trueEach !== null; // no order yet means no cost, so no profit either

  return html`<article class="detail">
    <header class="detail-head">
      <div class="with-tile"><${Tile} product=${product} size="l" /><div><h2>${product.name}</h2><p>${product.packs > 1 ? `${product.packs} packs per ${one}` : 'Single item'}</p></div></div>
      <div class="detail-actions"><${Button} onClick=${() => openProduct(product.id)}>Edit<//></div>
    </header>
    <p class="big-number big-words">${stockText(info.onHand, product)}</p>
    <p class="big-label">In stock${info.stockCost > 0.004 ? `, worth ${money(info.stockCost)} at what you paid` : ''}</p>

    ${info.short > 0 &&
    html`<div class="banner"><${Icon} name="warning" size=${22} /><span><strong>${plural(info.short, 'more pack')} sold than bought</strong><small>An order is probably missing.</small></span><${Button} onClick=${() => openOrder({ product })}>Add order<//></div>`}

    <section class="block">
      <h3>Where it is</h3>
      <div class="lines">
        ${places.map(([id, n]) => html`<${Line} key=${id} label=${placeName(id, app.state.channels)} value=${stockText(n, product)} />`)}
        ${info.onTheWay > 0 && html`<${Line} label="On the way" value=${stockText(info.onTheWay, product)} />`}
        ${!places.length && !info.onTheWay && html`<p class="quiet">None right now.</p>`}
      </div>
      <div class="button-row">
        <${Button} kind="blue" icon="sales" onClick=${() => openSale({ product })}>Log a sale<//>
        ${info.onHand > 0 && html`<${Button} icon="move" onClick=${() => openMove({ product })}>Move<//>`}
        ${holders.map((c) => (info.places[c.id] > 0 || info.byChannel[c.id]) && html`<${Button} key=${c.id} icon="count" onClick=${() => openCount(c.id)}>Count machine<//>`)}
      </div>
    </section>

    <section class="block">
      <h3>The numbers</h3>
      <div class="lines">
        ${info.trueEach !== null && html`<${Line} label="Costs you" sub="Each, with shipping and tax" value=${money(info.trueEach)} />`}
        ${sold && html`<${Line} label="Sells for" sub=${`Average, whole ${one}`} value=${money(sold.total / sold.qty)} />`}
        ${sold?.profitEach != null && html`<${Line} label="You make" sub=${`Average on a whole ${one}, after fees and shipping`} value=${html`<${Profit} value=${sold.profitEach} />`} strong />`}
        ${loose && html`<${Line} label="Sells for" sub="Average, single pack" value=${money(loose.total / loose.qty)} />`}
        ${loose?.profitEach != null && html`<${Line} label="You make" sub="Average on a single pack" value=${html`<${Profit} value=${loose.profitEach} />`} strong />`}
        ${info.soldPacks > 0 && html`<${Line} label="Sold so far" value=${stockText(info.soldPacks, product)} />
          <${Line} label="Profit so far" value=${html`<${Profit} value=${known ? info.profit : null} />`} />`}
        ${known && info.revenue > 0 && html`<${Line} label="You keep" sub="Of every sale, after everything" value=${percent(info.profit / info.revenue)} />`}
        ${info.daysToSell !== null && html`<${Line} label="Time to sell" sub="From arriving to sold" value=${plural(Math.max(1, Math.round(info.daysToSell)), 'day')} />`}
        ${info.runsOutOn && info.onHand > 0 && html`<${Line} label="Runs out around" sub="At the pace of the last 30 days" value=${friendlyDate(info.runsOutOn, app.today)} />`}
      </div>
    </section>

    ${byPlace.length > 0 && html`<section class="block"><h3>${`Profit per ${one}, by place`}</h3><${BarList} rows=${byPlace} /></section>`}
    ${points.length > 1 &&
    html`<${ChartCard} title="What it sells for" legend=${[{ name: 'Sold for', color: 'var(--c-blue)' }, { name: 'Cost you', color: 'var(--c-gray)' }]}
      table=${{ head: ['Date', 'Sold for', 'Cost you'], rows: [...points].reverse().map((p) => [p.label, money(p.value), p.cost === null ? 'Unknown' : money(p.cost)]) }}>
      <${LineChart} points=${points} height=${200} name="Sold for" extra=${{ key: 'cost', name: 'Cost you', color: 'var(--c-gray)' }} summary=${`Selling price of ${product.name} over time`} />
    <//>`}

    ${history.length > 0 &&
    html`<section class="block"><h3>History</h3><div class="order-lines">
      ${(all ? history : history.slice(0, 8)).map((h) => {
        const inside = html`<span class="round-icon"><${Icon} name=${h.icon} size=${17} /></span>
          <span class="list-main"><strong>${h.title}</strong><small>${[h.sub, friendlyDate(h.date, app.today)].filter(Boolean).join(' \u00b7 ')}</small></span>`;
        return h.path
          ? html`<a class="order-line" key=${h.id} href=${href(h.path)}>${inside}<span class="list-end"><b>${h.value}</b></span></a>`
          : html`<div class="order-line" key=${h.id}>${inside}<button type="button" class="link" onClick=${() => removeMove(h.move)}>Remove</button></div>`;
      })}
      ${!all && history.length > 8 && html`<button type="button" class="row row-button" onClick=${() => setAll(true)}>Show all ${history.length}</button>`}
    </div></section>`}
  </article>`;
}

export function Stock({ id }) {
  const app = useApp();
  const wide = useWide();
  const [query, setQuery] = useState('');
  const infos = app.products.map((p) => app.derived.products[p.id]);
  const active = infos.filter(isActive).sort((a, b) => b.onHand + b.onTheWay - (a.onHand + a.onTheWay) || a.product.name.localeCompare(b.product.name));
  const q = normalize(query);
  const shown = active.filter((i) => !q || q.split(' ').every((w) => normalize(i.product.name).includes(w)));
  const picked = id && app.state.products[id] && !app.state.products[id].deleted ? app.derived.products[id] : null;
  const info = picked || (wide ? shown[0] : null);
  const holders = app.channels.filter((c) => c.holds);
  const worth = sum(active, (i) => i.stockCost);

  return html`<${Split}
    title="Stock"
    base="/stock"
    id=${wide ? info?.product.id : picked?.product.id}
    sub=${active.length ? `${money(worth)} in stock` : ''}
    actions=${active.length > 0 &&
    html`${holders.map((c) => html`<${Button} key=${c.id} icon="count" onClick=${() => openCount(c.id)}><span class="clip">Count ${holders.length > 1 ? c.name : 'machine'}</span><//>`)}
      <${Button} icon="move" onClick=${() => openMove()}>Move<//>`}
    empty=${!active.length &&
    !picked &&
    html`<${Empty} icon="stock" title="Nothing in stock yet" action=${html`<${Button} kind="blue" size="l" onClick=${() => openOrder()}>Add an order<//>`}>
      Once you add an order, Packs counts what you have at home, in your vending machine and on the way.
    <//>`}
    list=${html`
      ${active.length > 5 && html`<div class="list-tools"><${SearchField} value=${query} onChange=${setQuery} placeholder="Search products" /></div>`}
      ${shown.map((i) => html`<${StockRow} key=${i.product.id} info=${i} app=${app} selected=${wide && i === info} />`)}
      ${!shown.length && html`<p class="quiet center">No products match.</p>`}`}
    detail=${info && html`<${ProductDetail} key=${info.product.id} info=${info} app=${app} />`}
  />`;
}
