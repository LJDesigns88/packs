// New order / edit order.

import { html, useMemo, useRef, useState } from '../../lib/preact.js';
import { live, orderMath, reprice } from '../core/engine.js';
import { addDays, friendlyDate, isISO, money, shortDate, todayISO } from '../core/format.js';
import { commit, newId, snapshot } from '../store.js';
import { go } from '../ui/nav.js';
import { Button, DateRow, Group, IconButton, Icon, Line, MoneyInput, MoneyRow, NumberInput, Row, Segmented, SelectRow, TextRow, cx, useWide } from '../ui/parts.js';
import { ProductPicker } from '../ui/product-picker.js';
import { ReceiptBox } from '../ui/receipt.js';
import { Sheet, openSheet, toast } from '../ui/sheet.js';
import { openAs } from './scan.js';

export const openOrder = (props = {}) => openSheet((close) => html`<${OrderForm} ...${props} onClose=${close} />`);

const blankItem = (product = null, qty = 1) => ({ id: newId('i'), product, qty, each: null, total: null });

function draftFrom({ id, copyOf, product, qty, supplier }) {
  const { state } = snapshot();
  const order = id && state.orders[id];
  if (order) {
    return {
      ...order,
      items: order.items.map((i) => ({ ...i, product: state.products[i.productId] || { id: i.productId, name: 'Removed product', packs: 1 }, each: i.qty ? i.total / i.qty : null, fixed: 'total' })),
      files: order.files || [],
    };
  }
  const same = copyOf && state.orders[copyOf];
  return {
    id: newId('o'), date: todayISO(), supplier: supplier || same?.supplier || '', number: '',
    items: same
      ? same.items.map((i) => ({ ...blankItem(state.products[i.productId], i.qty), each: i.qty ? i.total / i.qty : null, total: i.total }))
      : [blankItem(product, qty || 1)],
    shipping: null, tax: null, discount: null, other: null, arrived: false, arrivedOn: '', eta: '', files: [], notes: '',
  };
}

const isBlank = (i) => !i.product && !i.total;

/** Lays what the reader found over the form, without touching anything already typed. */
export function fillOrder(draft, fields, touched = new Set()) {
  const next = { ...draft };
  for (const key of ['supplier', 'date', 'number', 'shipping', 'tax', 'discount', 'other']) {
    const value = fields[key];
    if (touched.has(key) || value === null || value === undefined || value === '') continue;
    next[key] = value;
  }
  if (fields.items?.length && !touched.has('items')) {
    next.items = fields.items.map((i) => reprice(blankItem(i.product, i.qty), { total: i.total }));
  }
  return next;
}
/** What already has something in it. A second receipt leaves these alone. */
const filledIn = (draft) =>
  Object.keys(draft).filter((key) => (key === 'items' ? draft.items.some((i) => !isBlank(i)) : draft[key] !== null && draft[key] !== ''));

export const twinOrder = (draft) =>
  draft.number &&
  live(snapshot().state.orders).find((o) => o.id !== draft.id && o.number && o.number.toLowerCase() === draft.number.toLowerCase());

const AGAIN = [
  { id: 'none', label: 'Not sure' },
  { id: '7', label: 'In 1 week' },
  { id: '14', label: 'In 2 weeks' },
  { id: '30', label: 'In 30 days' },
  { id: 'date', label: 'Pick a date' },
];

export function OrderForm({ onClose, prefill, file, ...from }) {
  const { state, suppliers } = snapshot();
  const isNew = !from.id;
  const wide = useWide();
  const first = useMemo(() => {
    const blank = draftFrom(from);
    return prefill ? { ...fillOrder(blank, prefill.fields), files: prefill.files || [] } : blank;
  }, []);
  const [draft, setDraft] = useState(first);
  const [touched] = useState(() => new Set());
  const [read, setRead] = useState(prefill?.fields || null);
  const hasNumbers = useRef(!isNew || !!prefill?.fields.items.length);
  const [again, setAgain] = useState({ mode: 'none', date: '' });
  const [tried, setTried] = useState(false);

  const set = (patch) => {
    Object.keys(patch).forEach((k) => touched.add(k));
    setDraft((d) => ({ ...d, ...patch }));
  };
  const setItem = (id, patch) => {
    touched.add('items');
    setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? reprice(i, patch) : i)) }));
  };

  const math = orderMath(draft);
  const extras = math.extras !== 0;
  const off = read?.total && !read.second ? math.total - read.total : 0;
  const twin = isNew && twinOrder(draft);
  const filled = draft.items.filter((i) => !isBlank(i));
  const errors = {
    items: !filled.length
      ? 'Add at least one product.'
      : filled.some((i) => !i.product || !(i.qty > 0))
        ? 'Every line needs a product and how many you got.'
        : filled.some((i) => i.total === null)
          ? 'Add what you paid. Type 0 if it was free.'
          : '',
    date: isISO(draft.date) ? '' : 'Pick the order date.',
  };
  const bad = (i) => tried && !isBlank(i);
  const known = isNew ? draft.items.map((i) => i.product && state.restocks[i.product.id]).filter((r) => r && !r.deleted && r.everyDays) : [];

  const save = () => {
    setTried(true);
    const items = filled;
    if (errors.items || errors.date) {
      requestAnimationFrame(() => document.querySelector('dialog[open] .invalid input, dialog[open] .row-error input')?.focus());
      return;
    }
    const changes = [];
    for (const { product } of items) {
      const mine = state.products[product.id];
      if ((!mine || mine.deleted) && !changes.some(([, r]) => r.id === product.id)) changes.push(['products', product]);
    }
    const { items: _, ...rest } = draft;
    changes.push(['orders', {
      ...rest,
      supplier: draft.supplier.trim(),
      number: draft.number.trim(),
      notes: draft.notes.trim(),
      arrivedOn: draft.arrived ? draft.arrivedOn || draft.date : '',
      items: items.map((i) => ({ id: i.id, productId: i.product.id, qty: i.qty, total: i.total || 0 })),
    }]);
    if (isNew && again.mode !== 'none') {
      const date = again.mode === 'date' ? again.date : addDays(draft.date, Number(again.mode));
      if (isISO(date)) {
        for (const id of new Set(items.map((i) => i.product.id))) {
          const old = state.restocks[id];
          changes.push(['restocks', { ...(old?.deleted ? {} : old), id, date, supplier: draft.supplier.trim() }]);
        }
      }
    }
    const undo = commit(changes);
    onClose();
    toast(isNew ? 'Order saved' : 'Changes saved', { action: 'Undo', onAction: undo });
    if (isNew && wide) go(`/orders/${draft.id}`);
  };

  const receipt = html`<${ReceiptBox}
    kind="order"
    files=${draft.files}
    start=${file}
    onFiles=${(change) => setDraft((d) => ({ ...d, files: change(d.files) }))}
    onRead=${(fields, empty) => {
      if (empty) return;
      const second = hasNumbers.current;
      hasNumbers.current = true;
      setRead((now) => (now?.items.length ? now : { ...fields, second }));
      setDraft((d) => fillOrder(d, fields, second ? new Set([...touched, ...filledIn(d)]) : touched));
    }}
  />`;

  return html`<${Sheet}
    title=${isNew ? 'New order' : 'Edit order'}
    size="wide"
    onSubmit=${save}
    dirty=${JSON.stringify(draft) !== JSON.stringify(first) || !!prefill}
    footer=${html`<div class="foot-sum"><span>Total</span><strong>${money(math.total)}</strong></div>
      <${Button} kind="blue" size="l" type="submit">${isNew ? 'Save order' : 'Save'}<//>`}
  >
    <div class="form-split">
      <div class="form-side">${receipt}</div>
      <div class="form-main">
        ${read?.items?.length > 0 && !read.second &&
        html`<p class="note"><${Icon} name="done" size=${18} /><span>Filled in from your receipt. Give it a quick check.${prefill?.scanned && html` <button type="button" class="link" onClick=${() => {
          onClose();
          openAs('sale', prefill);
        }}>It\u2019s a sale</button>`}</span></p>`}
        ${twin && html`<p class="note note-warn"><${Icon} name="warning" size=${18} /> You already saved order ${twin.number} on ${shortDate(twin.date)}.</p>`}

        <${Group} title="Products" footer=${tried && errors.items ? html`<span class="loss" role="alert">${errors.items}</span>` : ''}>
          ${draft.items.map(
            (item) => html`<div key=${item.id} class="item">
              <${ProductPicker} value=${item.product} invalid=${bad(item) && !item.product} autofocus=${isNew && !file && !prefill && wide && draft.items.length === 1 && !item.product}
                onChange=${(product) => setItem(item.id, { product })} />
              <div class="cells">
                <label class=${cx('cell', bad(item) && !(item.qty > 0) && 'invalid')}><span>How many</span><${NumberInput} value=${item.qty} onChange=${(qty) => setItem(item.id, { qty: qty === null ? null : Math.round(qty) })} /></label>
                <label class="cell"><span>Each</span><${MoneyInput} value=${item.each} onChange=${(each) => setItem(item.id, { each })} /></label>
                <label class=${cx('cell', bad(item) && item.total === null && 'invalid')}><span>Total</span><${MoneyInput} value=${item.total} onChange=${(total) => setItem(item.id, { total })} /></label>
              </div>
              ${draft.items.length > 1 &&
              html`<${IconButton} icon="close" size=${16} class="item-remove" label=${`Remove ${item.product?.name || 'this product'}`}
                onClick=${() => {
                  touched.add('items');
                  setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }));
                }} />`}
            </div>`,
          )}
          <button type="button" class="row row-button" onClick=${() => setDraft((d) => ({ ...d, items: [...d.items, blankItem()] }))}>
            <${Icon} name="plus" size=${18} stroke=${2} /> Add another product
          </button>
        <//>

        <${Group} title="Order">
          <${TextRow} label="Bought from" placeholder="Supplier name" value=${draft.supplier} list="suppliers" autocapitalize="words" onChange=${(supplier) => set({ supplier })} />
          <datalist id="suppliers">${suppliers.map((s) => html`<option key=${s} value=${s} />`)}</datalist>
          <${DateRow} label="Order date" value=${draft.date} max=${addDays(todayISO(), 1)} error=${tried && errors.date} onChange=${(date) => set({ date })} />
          <${TextRow} label="Order number" placeholder="Optional" value=${draft.number} autocapitalize="characters" onChange=${(number) => set({ number })} />
          <${Row} label="Status">
            <${Segmented} label="Status" value=${draft.arrived ? 'yes' : 'no'} options=${[{ id: 'no', label: 'On the way' }, { id: 'yes', label: 'Arrived' }]}
              onChange=${(v) => set({ arrived: v === 'yes', arrivedOn: v === 'yes' ? draft.arrivedOn || draft.date : '' })} />
          <//>
          ${draft.arrived
            ? html`<${DateRow} key="on" label="Arrived on" value=${draft.arrivedOn} onChange=${(arrivedOn) => set({ arrivedOn })} />`
            : html`<${DateRow} key="eta" label="Expected" hint="Optional" value=${draft.eta} onChange=${(eta) => set({ eta })} />`}
        <//>

        <${Group} title="Costs" footer=${extras ? 'Shipping, tax and fees are shared across the products, so your profit is based on what you really paid.' : ''}>
          <${MoneyRow} label="Shipping" value=${draft.shipping} onChange=${(shipping) => set({ shipping })} />
          <${MoneyRow} label="Tax" value=${draft.tax} onChange=${(tax) => set({ tax })} />
          <${MoneyRow} label="Other fees" value=${draft.other} onChange=${(other) => set({ other })} />
          <${MoneyRow} label="Discount" value=${draft.discount} onChange=${(discount) => set({ discount })} />
          <div class="row row-lines">
            <${Line} label="Total" value=${money(math.total)} strong />
            ${Math.abs(off) > 0.011 && html`<p class="note note-warn">The receipt says ${money(read.total)}. This is ${money(Math.abs(off))} ${off > 0 ? 'more' : 'less'}.</p>`}
          </div>
        <//>

        ${isNew &&
        html`<${Group} title="When can you order more?" footer=${known.length ? 'Products with a repeat rule in Restock already update by themselves.' : 'Packs counts down to this day in Restock.'}>
          <${SelectRow} label="Order again" value=${again.mode} options=${AGAIN} onChange=${(mode) => setAgain({ ...again, mode })} />
          ${again.mode === 'date'
            ? html`<${DateRow} label="Date" value=${again.date} min=${todayISO()} onChange=${(date) => setAgain({ ...again, date })} />`
            : again.mode !== 'none' && isISO(draft.date) && html`<${Row} label="That\u2019s"><span class="quiet">${friendlyDate(addDays(draft.date, Number(again.mode)))}</span><//>`}
        <//>`}

        <${Group} title="Notes">
          <textarea rows="3" aria-label="Notes" placeholder="Anything worth remembering" value=${draft.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea>
        <//>
      </div>
    </div>
  <//>`;
}
