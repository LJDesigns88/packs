// When you can order more of each product, and what is already on its way.

import { html, useState } from '../../lib/preact.js';
import { stockText } from '../core/catalog.js';
import { nextOrderDate } from '../core/engine.js';
import { calendarFile, googleCalendarLink } from '../core/export.js';
import { daysBetween, friendlyDate, longDate, money, plural, shortDate } from '../core/format.js';
import { commit, snapshot, useApp } from '../store.js';
import { href } from '../ui/nav.js';
import { Button, DateRow, Empty, Group, Icon, IconButton, Row, SelectRow, Stepper, TextRow, Tile, cx, download } from '../ui/parts.js';
import { ProductPicker } from '../ui/product-picker.js';
import { Sheet, openSheet, toast } from '../ui/sheet.js';
import { PageHead, titleOf, productOf } from './common.js';
import { openOrder } from './order-form.js';
import { etaText, markArrived } from './orders.js';

export const openRestock = (product) => openSheet((close) => html`<${RestockForm} product=${product} onClose=${close} />`);

/** Every product with its next order date, soonest first. */
export function restockList(app) {
  return app.products
    .map((product) => {
      const rule = app.state.restocks[product.id];
      const info = app.derived.products[product.id];
      const date = nextOrderDate(rule, info);
      return { product, info, rule: rule?.deleted ? null : rule, date, days: date ? daysBetween(app.today, date) : null };
    })
    .filter((r) => r.rule || r.info.boughtPacks > 0)
    .sort((a, b) => (a.days ?? 1e6) - (b.days ?? 1e6) || a.product.name.localeCompare(b.product.name));
}

const orderText = ({ product, rule }) => {
  const limit = rule?.limit ? ` (limit ${rule.limit})` : '';
  return `Order ${product.name}${limit}`;
};
const orderProps = ({ product, rule, info }) => ({ product, qty: rule?.limit || info.lastOrder?.qty || 1, supplier: rule?.supplier || info.lastOrder?.supplier });

function RestockCard({ item, app }) {
  const { product, info, rule, date, days } = item;
  const ready = date && days <= 0;
  const facts = [
    info.onHand || info.onTheWay ? `${stockText(info.onHand, product)} in stock` : 'None in stock',
    info.onTheWay > 0 && `${stockText(info.onTheWay, product)} on the way`,
    info.runsOutOn && info.onHand > 0 && `runs out around ${friendlyDate(info.runsOutOn, app.today)}`,
  ].filter(Boolean);
  const last = info.lastOrder;
  return html`<article class=${cx('restock', ready && 'ready')}>
    <a class="restock-name" href=${href(`/stock/${product.id}`)}><${Tile} product=${product} /><span><strong>${product.name}</strong><small>${facts.join(', ')}</small></span></a>
    <div class="restock-when">
      <strong>${!date ? 'No date set' : days < 0 ? 'Ready now' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`}</strong>
      <small>${date ? [longDate(date).replace(/, \d{4}$/, ''), rule.everyDays && `every ${plural(rule.everyDays, 'day')}`, rule.limit && `limit ${rule.limit}`].filter(Boolean).join(' \u00b7 ') : last ? `Last ordered ${friendlyDate(last.date, app.today)}, ${last.qty} at ${money(last.trueEach)}` : 'Not ordered yet'}</small>
      ${rule?.note && html`<small>${rule.note}</small>`}
    </div>
    <div class="restock-actions">
      ${date && days > 0 && html`<${IconButton} icon="remind" label="Add to your calendar" onClick=${() => openCalendar(item)} />`}
      <${Button} onClick=${() => openRestock(product)}>${date ? 'Change' : 'Set a date'}<//>
      <${Button} kind=${ready ? 'blue' : 'gray'} onClick=${() => openOrder(orderProps(item))}>Order<//>
    </div>
  </article>`;
}

function openCalendar(item) {
  const event = { id: item.product.id, title: orderText(item), date: item.date, notes: [item.rule.supplier && `From ${item.rule.supplier}`, item.rule.note].filter(Boolean).join('\n') };
  openSheet(
    (close) => html`<${Sheet} title="Add to calendar" size="s" cancel="Done">
      <p class="sheet-text">${event.title}, ${longDate(event.date)}.</p>
      <div class="stack">
        <${Button} size="l" kind="blue" icon="remind" onClick=${() => {
          download('order-reminder.ics', calendarFile(event), 'text/calendar');
          close();
        }}>Apple or Outlook calendar<//>
        <a class="btn btn-gray btn-l" href=${googleCalendarLink(event)} target="_blank" rel="noopener" onClick=${close}><${Icon} name="external" size=${18} stroke=${2} />Google Calendar</a>
      </div>
    <//>`,
  );
}

/** What is saved for a product, and what the form starts with. A date that is used up is left out. */
function startFrom(product) {
  const { state, derived } = snapshot();
  const info = product && derived.products[product.id];
  const saved = product && state.restocks[product.id];
  const old = saved && !saved.deleted ? saved : null;
  const date = old?.date && nextOrderDate(old, info) === old.date ? old.date : '';
  return { old, last: info?.lastOrder, draft: { everyDays: null, limit: null, note: '', ...old, date, supplier: old?.supplier || info?.lastOrder?.supplier || '' } };
}

function RestockForm({ product: start, onClose }) {
  const { state, derived, suppliers } = snapshot();
  const [product, setProduct] = useState(start || null);
  const { old, last } = startFrom(product);
  const [draft, setDraft] = useState(() => startFrom(start).draft);
  const [mode, setMode] = useState(draft.everyDays ? 'repeat' : 'date');
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const rule = { ...draft, everyDays: mode === 'repeat' ? draft.everyDays : null, updatedAt: Date.now() };
  const date = product && nextOrderDate(rule, derived.products[product.id]);
  const choose = (next) => {
    setProduct(next);
    const { old: known, draft: fresh } = startFrom(next);
    if (known || old) {
      setDraft(fresh);
      setMode(fresh.everyDays ? 'repeat' : 'date');
    } else if (!draft.supplier) set({ supplier: fresh.supplier });
  };
  const save = () => {
    if (!product) return;
    const known = state.products[product.id];
    const undo = commit([
      ...(!known || known.deleted ? [['products', product]] : []),
      ['restocks', { ...rule, id: product.id, supplier: draft.supplier.trim(), note: draft.note.trim() }],
    ]);
    onClose();
    toast('Restock date saved', { action: 'Undo', onAction: undo });
  };
  return html`<${Sheet} title="When can you order more?" onSubmit=${save}
    footer=${html`<div class="foot-sum"><span>Next order</span><strong class="foot-small">${date ? friendlyDate(date) : 'No date yet'}</strong></div>
      <${Button} kind="blue" size="l" type="submit" disabled=${!product}>Save<//>`}>
    ${!start && html`<${Group} title="Product"><div class="item"><${ProductPicker} value=${product} onChange=${choose} /></div><//>`}
    <${Group} footer=${mode === 'repeat' ? (last ? `Counts from your last order, ${shortDate(last.date)}. It moves forward by itself each time you order.` : 'Starts counting from your first order.') : ''}>
      <${SelectRow} label="You can order" value=${mode} onChange=${(next) => {
        setMode(next);
        if (next === 'repeat' && !draft.everyDays) set({ everyDays: 14 });
      }} options=${[{ id: 'date', label: 'On a date' }, { id: 'repeat', label: 'Every so many days' }]} />
      ${mode === 'repeat'
        ? html`<${Row} key="every" label="Days between orders">${(id) => html`<${Stepper} id=${id} label="Days between orders" min=${1} max=${365} value=${draft.everyDays} onChange=${(everyDays) => set({ everyDays })} />`}<//>
            <${DateRow} key="next" label="Next date" hint="If you know it" value=${draft.date} onChange=${(value) => set({ date: value })} />`
        : html`<${DateRow} key="date" label="Date" value=${draft.date} onChange=${(value) => set({ date: value })} />`}
    <//>
    <${Group}>
      <${Row} label="Limit per order" hint="0 means no limit">${(id) => html`<${Stepper} id=${id} label="Limit per order" value=${draft.limit || 0} onChange=${(n) => set({ limit: n || null })} />`}<//>
      <${TextRow} label="Supplier" placeholder="Optional" list="restock-suppliers" value=${draft.supplier} onChange=${(supplier) => set({ supplier })} />
      <datalist id="restock-suppliers">${suppliers.map((s) => html`<option key=${s} value=${s} />`)}</datalist>
      <${TextRow} label="Note" placeholder="Optional" value=${draft.note} onChange=${(note) => set({ note })} />
    <//>
    ${old && html`<div class="button-row center"><${Button} kind="red" onClick=${() => {
      const undo = commit([['restocks', { id: product.id, deleted: true }]]);
      onClose();
      toast('Date removed', { action: 'Undo', onAction: undo });
    }}>Remove date<//></div>`}
  <//>`;
}

export function Restock() {
  const app = useApp();
  const list = restockList(app);
  const ready = list.filter((r) => r.date && r.days <= 0);
  const soon = list.filter((r) => r.date && r.days > 0);
  const none = list.filter((r) => !r.date);
  const waiting = app.orders.filter((o) => !o.arrived).sort((a, b) => (a.eta || '9').localeCompare(b.eta || '9'));
  const section = (title, items) => items.length > 0 && html`<section class="section"><h2>${title}</h2><div class="restocks">${items.map((r) => html`<${RestockCard} key=${r.product.id} item=${r} app=${app} />`)}</div></section>`;
  const head = html`<${PageHead} title="Restock" sub=${list.length || waiting.length ? 'When you can order more, and what\u2019s on its way' : ''}>
    ${list.length > 0 && html`<${Button} icon="remind" onClick=${() => openRestock()}>Add a date<//>`}
  <//>`;
  if (!list.length && !waiting.length) {
    return html`<div class="page">${head}<${Empty} icon="restock" title="Never miss a restock" action=${html`<${Button} kind="blue" size="l" onClick=${() => openRestock()}>Set your first date<//>`}>
      Tell Packs when your supplier lets you order again. It counts down, and can add a reminder to your calendar.
    <//></div>`;
  }
  return html`<div class="page">${head}
    ${section('You can order now', ready)}
    ${section('Coming up', soon)}
    ${waiting.length > 0 &&
    html`<section class="section"><h2>On the way</h2><div class="card list-card">
      ${waiting.map(
        (o) => html`<div class="order-line" key=${o.id}>
          <${Tile} product=${productOf(app.state, o.items[0]?.productId)} />
          <a class="list-main" href=${href(`/orders/${o.id}`)}><strong>${titleOf(o.items, app.state)}</strong><small>${[plural(app.derived.orders[o.id].units, 'item'), o.supplier, etaText(o, app.today)].filter(Boolean).join(' \u00b7 ')}</small></a>
          <${Button} onClick=${() => markArrived(o)}>Mark arrived<//>
        </div>`,
      )}
    </div></section>`}
    ${section('No date yet', none)}
  </div>`;
}
