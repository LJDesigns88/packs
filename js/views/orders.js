// Everything you bought.

import { html, useState } from '../../lib/preact.js';
import { normalize } from '../core/catalog.js';
import { daysBetween, friendlyDate, longDate, money, plural, shortDate, sum, todayISO } from '../core/format.js';
import { commit, useApp } from '../store.js';
import { go, href } from '../ui/nav.js';
import { Button, Empty, Icon, IconButton, Line, Meter, Profit, SearchField, Segmented, Status, Tile, cx, useWide } from '../ui/parts.js';
import { Receipts } from '../ui/receipt.js';
import { toast } from '../ui/sheet.js';
import { MonthList, Split, productOf, titleOf } from './common.js';
import { openOrder } from './order-form.js';

export const markArrived = (order) => {
  const undo = commit([['orders', { ...order, arrived: true, arrivedOn: todayISO() }]]);
  toast('Marked as arrived', { action: 'Undo', onAction: undo });
};

export const etaText = (order, today) => {
  if (!order.eta) return `Ordered ${shortDate(order.date, today)}`;
  const days = daysBetween(today, order.eta);
  return days < 0 ? `Expected ${shortDate(order.eta, today)}, ${plural(-days, 'day')} late` : `Expected ${friendlyDate(order.eta, today)}`;
};

function OrderRow({ order, app, selected }) {
  const info = app.derived.orders[order.id];
  const left = sum(info.lines, (l) => l.left);
  return html`<a class=${cx('list-row', selected && 'selected')} href=${href(`/orders/${order.id}`)} aria-current=${selected || undefined}>
    <${Tile} product=${productOf(app.state, order.items[0]?.productId)} />
    <span class="list-main">
      <strong>${titleOf(order.items, app.state)}</strong>
      <small>${[plural(info.units, 'item'), order.supplier].filter(Boolean).join(' \u00b7 ')}</small>
    </span>
    <span class="list-end">
      <b>${money(info.total)}</b>
      <small>${!order.arrived ? html`<${Status} tone="wait">On the way<//>` : left < 0.01 && info.units ? 'Sold out' : friendlyDate(order.date, app.today)}</small>
    </span>
  </a>`;
}

/** "shipping and tax", for whichever extras this order had. */
const extrasOf = (order) => {
  const names = [order.shipping && 'shipping', order.tax && 'tax', order.other && 'fees', order.discount && 'discount'].filter(Boolean);
  return names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

function OrderDetail({ order, app }) {
  const info = app.derived.orders[order.id];
  const sold = sum(info.lines, (l) => l.sold);
  const back = info.profit + info.cost;
  const remove = () => {
    const undo = commit([['orders', { id: order.id, deleted: true }]]);
    go('/orders', { replace: true });
    toast('Order deleted', { action: 'Undo', onAction: undo });
  };
  const round = (n) => Math.round(n * 100) / 100;
  return html`<article class="detail">
    <header class="detail-head">
      <div>
        <h2>${order.supplier || 'Order'}</h2>
        <p>${longDate(order.date)}${order.number ? ` \u00b7 ${order.number}` : ''}</p>
      </div>
      <div class="detail-actions">
        <${Button} onClick=${() => openOrder({ id: order.id })}>Edit<//>
        <${IconButton} icon="trash" label="Delete order" onClick=${remove} />
      </div>
    </header>
    <p class="big-number">${money(info.total)}</p>
    <p class="big-label">Total paid for ${plural(info.units, 'item')}</p>

    ${!order.arrived &&
    html`<div class="banner banner-slim"><${Icon} name="truck" size=${22} /><span><strong>On the way</strong><small>${etaText(order, app.today)}</small></span>
      <${Button} onClick=${() => markArrived(order)}>Mark arrived<//></div>`}

    <section class="block">
      <h3>Products</h3>
      <div class="order-lines">
        ${info.lines.map((line) => {
          const product = productOf(app.state, line.productId);
          return html`<a class="order-line" key=${line.id} href=${href(`/stock/${line.productId}`)}>
            <${Tile} product=${product} />
            <span class="list-main"><strong>${product.name}</strong>
              <small>${line.qty} at ${money(line.each)}${Math.abs(line.trueEach - line.each) > 0.004 && `, or ${money(line.trueEach)} with ${extrasOf(order)}`}</small></span>
            <span class="list-end"><b>${money(line.total)}</b><small>${line.sold > 0.001 ? `${round(line.sold)} of ${line.qty} sold` : 'None sold yet'}</small></span>
          </a>`;
        })}
      </div>
      <div class="lines">
        ${info.extras !== 0 && html`<${Line} label="Products" value=${money(info.subtotal)} />`}
        ${!!order.shipping && html`<${Line} label="Shipping" value=${money(order.shipping)} />`}
        ${!!order.tax && html`<${Line} label="Tax" value=${money(order.tax)} />`}
        ${!!order.other && html`<${Line} label="Other fees" value=${money(order.other)} />`}
        ${!!order.discount && html`<${Line} label="Discount" value=${money(-order.discount)} />`}
        <${Line} label="Total" value=${money(info.total)} strong />
      </div>
    </section>

    <section class="block">
      <h3>How this order is doing</h3>
      <${Meter} value=${info.units ? sold / info.units : 0} label=${`${round(sold)} of ${info.units} sold`} />
      <div class="trio">
        <div><b>${round(sold)} of ${info.units}</b><small>Sold</small></div>
        <div><b>${info.total > 0 ? `${Math.round((back / info.total) * 100)}%` : '\u2013'}</b><small>Of your money back</small></div>
        <div><b><${Profit} value=${sold ? info.profit : 0} /></b><small>Profit so far</small></div>
      </div>
    </section>

    ${order.files?.length > 0 && html`<section class="block"><h3>Receipt</h3><${Receipts} files=${order.files} /></section>`}
    ${order.notes && html`<section class="block"><h3>Notes</h3><p class="notes">${order.notes}</p></section>`}
    <div class="detail-foot">
      <${Button} icon="repeat" onClick=${() => openOrder({ copyOf: order.id })}>Order this again<//>
    </div>
  </article>`;
}

export function Orders({ id }) {
  const app = useApp();
  const wide = useWide();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const q = normalize(query);
  const shown = app.orders.filter((o) => {
    if (filter === 'way' && o.arrived) return false;
    if (filter === 'here' && !o.arrived) return false;
    if (!q) return true;
    const text = normalize([o.supplier, o.number, o.notes, ...o.items.map((i) => productOf(app.state, i.productId).name)].join(' '));
    return q.split(' ').every((w) => text.includes(w));
  });
  const picked = id && app.state.orders[id] && !app.state.orders[id].deleted ? app.state.orders[id] : null;
  const order = picked || (wide ? shown[0] : null);
  const waiting = app.orders.filter((o) => !o.arrived).length;

  return html`<${Split}
    title="Orders"
    base="/orders"
    id=${wide ? order?.id : picked?.id}
    sub=${app.orders.length ? `${plural(app.orders.length, 'order')}, ${money(app.derived.totals.spent)} paid` : ''}
    empty=${!app.orders.length &&
    html`<${Empty} icon="orders" title="Your orders will live here" action=${html`<${Button} kind="blue" size="l" onClick=${() => openOrder()}>Add your first order<//>`}>
      Drop in a receipt or invoice and Packs fills in the products, how many you got and what you paid.
    <//>`}
    list=${html`
      <div class="list-tools">
        <${SearchField} value=${query} onChange=${setQuery} placeholder="Search orders" />
        ${waiting > 0 && html`<${Segmented} label="Show" value=${filter} onChange=${setFilter} options=${[{ id: 'all', label: 'All' }, { id: 'way', label: `On the way ${waiting}` }, { id: 'here', label: 'Arrived' }]} />`}
      </div>
      <${MonthList} name="orders" records=${shown} selected=${wide && order?.id} total=${(list) => money(sum(list, (o) => app.derived.orders[o.id].total))}
        row=${(o) => html`<${OrderRow} key=${o.id} order=${o} app=${app} selected=${wide && o.id === order?.id} />`} />
      ${!shown.length && html`<p class="quiet center">No orders match.</p>`}`}
    detail=${order && html`<${OrderDetail} key=${order.id} order=${order} app=${app} />`}
  />`;
}
