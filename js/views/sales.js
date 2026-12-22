// Everything you sold.

import { html, useState } from '../../lib/preact.js';
import { normalize } from '../core/catalog.js';
import { friendlyDate, longDate, money, percent, plural, shortDate, sum } from '../core/format.js';
import { commit, useApp } from '../store.js';
import { go, href } from '../ui/nav.js';
import { Button, Empty, Icon, IconButton, Line, Profit, SearchField, Tile, cx, useWide } from '../ui/parts.js';
import { Receipts } from '../ui/receipt.js';
import { toast } from '../ui/sheet.js';
import { MonthList, Split, countOf, productOf, titleOf } from './common.js';
import { openOrder } from './order-form.js';
import { openSale } from './sale-form.js';

export const channelName = (state, id) => state.channels[id]?.name || 'Somewhere else';

export function SaleRow({ sale, app, selected, withDate }) {
  const info = app.derived.sales[sale.id];
  const product = productOf(app.state, sale.items[0]?.productId);
  const qty = sale.items.length === 1 ? (sale.items[0].qty === 1 && sale.items[0].unit !== 'pack' ? '' : countOf(sale.items[0], product)) : plural(info.units, 'item');
  return html`<a class=${cx('list-row', selected && 'selected')} href=${href(`/sales/${sale.id}`)} aria-current=${selected || undefined}>
    <${Tile} product=${product} />
    <span class="list-main">
      <strong>${titleOf(sale.items, app.state)}</strong>
      <small>${[channelName(app.state, sale.channelId), qty, withDate && friendlyDate(sale.date, app.today)].filter(Boolean).join(' \u00b7 ')}</small>
    </span>
    <span class="list-end"><b>${money(info.revenue)}</b><small><${Profit} value=${info.profit} /></small></span>
  </a>`;
}

function SaleDetail({ sale, app }) {
  const info = app.derived.sales[sale.id];
  const place = channelName(app.state, sale.channelId);
  const goods = info.revenue - (sale.shipCharged || 0);
  const remove = () => {
    const linked = Object.values(app.state.visits).filter((v) => v.saleId === sale.id && !v.deleted);
    const undo = commit([['sales', { id: sale.id, deleted: true }], ...linked.map((v) => ['visits', { id: v.id, deleted: true }])]);
    go('/sales', { replace: true });
    toast('Sale deleted', { action: 'Undo', onAction: undo });
  };
  // Which orders the packs came from.
  const from = new Map();
  for (const item of info.items) for (const part of item.parts) from.set(part.orderId, (from.get(part.orderId) || 0) + part.packs);
  const sources = [...from.keys()].map((id) => app.state.orders[id]).filter(Boolean);
  const single = sale.items.length === 1 ? sale.items[0] : null;

  return html`<article class="detail">
    <header class="detail-head">
      <div><h2>${titleOf(sale.items, app.state)}</h2><p>${place} \u00b7 ${longDate(sale.date)}</p></div>
      <div class="detail-actions">
        <${Button} onClick=${() => openSale({ id: sale.id })}>Edit<//>
        <${IconButton} icon="trash" label="Delete sale" onClick=${remove} />
      </div>
    </header>
    <p class="big-number">${info.profit === null ? money(info.revenue) : html`<${Profit} value=${info.profit} />`}</p>
    <p class="big-label">${info.profit === null ? 'Sold for' : info.margin !== null ? `Profit. You keep ${percent(info.margin)} of the sale.` : 'Profit'}</p>

    ${info.profit === null &&
    html`<div class="banner"><${Icon} name="warning" size=${22} /><span><strong>Cost not known yet</strong><small>Add the order you bought this with to see your profit.</small></span>
      <${Button} onClick=${() => openOrder({ product: productOf(app.state, info.items.find((i) => !i.costKnown)?.productId) })}>Add order<//></div>`}

    <section class="block">
      <h3>How it adds up</h3>
      <div class="lines">
        ${sale.items.length > 1
          ? info.items.map((i) => html`<${Line} key=${i.id} label=${productOf(app.state, i.productId).name} sub=${countOf(i, productOf(app.state, i.productId))} value=${money(i.total)} />`)
          : html`<${Line} label="Sold for" sub=${single && single.qty > 1 ? `${countOf(single, productOf(app.state, single.productId))} at ${money(info.items[0].each)}` : ''} value=${money(goods)} />`}
        ${!!sale.shipCharged && html`<${Line} label="Shipping the buyer paid" value=${money(sale.shipCharged)} />`}
        ${!!info.fees && html`<${Line} label=${`${place} fees`} value=${money(-info.fees)} />`}
        ${!!info.shipping && html`<${Line} label="Shipping you paid" value=${money(-info.shipping)} />`}
        ${info.costKnown && html`<${Line} label="What you paid for it" sub=${info.missingPacks ? 'Partly a guess: some packs have no order yet' : single && single.qty > 1 ? `${money(info.items[0].costEach)} each` : ''} value=${money(-info.cost)} />`}
        <${Line} label="Profit" value=${html`<${Profit} value=${info.profit} />`} strong />
      </div>
    </section>

    ${sources.length > 0 &&
    html`<section class="block"><h3>Came from</h3><div class="order-lines">
      ${sources.map(
        (o) => html`<a class="order-line" key=${o.id} href=${href(`/orders/${o.id}`)}><span class="list-main"><strong>${o.supplier || 'Order'}</strong><small>Ordered ${shortDate(o.date, app.today)}</small></span><${Icon} name="right" size=${18} /></a>`,
      )}
    </div></section>`}
    ${sale.files?.length > 0 && html`<section class="block"><h3>Screenshot</h3><${Receipts} files=${sale.files} label="Screenshot" /></section>`}
    ${(sale.number || sale.buyer || sale.notes) &&
    html`<section class="block"><h3>Details</h3>
      <div class="lines">${sale.number && html`<${Line} label="Order number" value=${sale.number} tone="long" />`}${sale.buyer && html`<${Line} label="Buyer" value=${sale.buyer} tone="long" />`}</div>
      ${sale.notes && html`<p class="notes">${sale.notes}</p>`}</section>`}
  </article>`;
}

export function Sales({ id }) {
  const app = useApp();
  const wide = useWide();
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState('all');
  const q = normalize(query);
  const used = app.channels.filter((c) => app.sales.some((s) => s.channelId === c.id));
  const shown = app.sales.filter((s) => {
    if (place !== 'all' && s.channelId !== place) return false;
    if (!q) return true;
    const text = normalize([channelName(app.state, s.channelId), s.number, s.buyer, s.notes, ...s.items.map((i) => productOf(app.state, i.productId).name)].join(' '));
    return q.split(' ').every((w) => text.includes(w));
  });
  const picked = id && app.state.sales[id] && !app.state.sales[id].deleted ? app.state.sales[id] : null;
  const sale = picked || (wide ? shown[0] : null);

  return html`<${Split}
    title="Sales"
    base="/sales"
    id=${wide ? sale?.id : picked?.id}
    sub=${app.sales.length ? `${plural(app.sales.length, 'sale')}, ${money(app.derived.totals.revenue)} in` : ''}
    empty=${!app.sales.length &&
    html`<${Empty} icon="sales" title="Your sales will live here" action=${html`<${Button} kind="blue" size="l" onClick=${() => openSale()}>Log your first sale<//>`}>
      Pick what sold, where and for how much. Or drop in a screenshot from eBay, Facebook or anywhere else and Packs fills it in.
    <//>`}
    list=${html`
      <div class="list-tools">
        <${SearchField} value=${query} onChange=${setQuery} placeholder="Search sales" />
        ${used.length > 1 &&
        html`<div class="filter-chips" role="group" aria-label="Where it sold">
          ${[{ id: 'all', name: 'All' }, ...used].map((c) => html`<button type="button" key=${c.id} class=${cx('filter', place === c.id && 'on')} aria-pressed=${place === c.id} onClick=${() => setPlace(c.id)}>${c.name}</button>`)}
        </div>`}
      </div>
      <${MonthList} name="sales" records=${shown} selected=${wide && sale?.id} total=${(list) => html`<${Profit} value=${list.every((s) => app.derived.sales[s.id].profit === null) ? null : sum(list, (s) => app.derived.sales[s.id].profit)} />`}
        row=${(s) => html`<${SaleRow} key=${s.id} sale=${s} app=${app} withDate selected=${wide && s.id === sale?.id} />`} />
      ${!shown.length && html`<p class="quiet center">No sales match.</p>`}`}
    detail=${sale && html`<${SaleDetail} key=${sale.id} sale=${sale} app=${app} />`}
  />`;
}
