// New sale / edit sale. Built so a sale can be logged on a phone in a few taps.

import { html, useMemo, useRef, useState } from '../../lib/preact.js';
import { stockText, typeOf, unitNoun } from '../core/catalog.js';
import { estimateFee, live, reprice } from '../core/engine.js';
import { addDays, isISO, money, plural, shortDate, sum, todayISO } from '../core/format.js';
import { commit, newId, preview, setSettings, snapshot } from '../store.js';
import { go } from '../ui/nav.js';
import { Button, Chips, DateRow, Group, Icon, IconButton, MoneyInput, MoneyRow, Profit, Segmented, Stepper, TextRow, Tile, cx, useWide } from '../ui/parts.js';
import { ProductPicker } from '../ui/product-picker.js';
import { ReceiptBox } from '../ui/receipt.js';
import { Sheet, openSheet, toast } from '../ui/sheet.js';
import { openAs } from './scan.js';

export const openSale = (props = {}) => openSheet((close) => html`<${SaleForm} ...${props} onClose=${close} />`);

const blankItem = (product, unit = 'item') => ({ id: newId('i'), product: product || null, unit, qty: 1, each: null, total: null });
const placeOf = (id) => snapshot().channels.find((c) => c.id === id);
const unitFor = (product, channel) => (product?.packs > 1 && channel?.unit === 'pack' ? 'pack' : 'item');

function draftFrom({ id, product, channelId }) {
  const { state, settings, channels } = snapshot();
  const sale = id && state.sales[id];
  if (sale) {
    return {
      ...sale,
      items: sale.items.map((i) => ({ ...i, product: state.products[i.productId] || { id: i.productId, name: 'Removed product', packs: 1 }, each: i.qty ? i.total / i.qty : null, fixed: 'total' })),
      files: sale.files || [],
    };
  }
  const channel = placeOf(channelId || settings.lastChannel) || channels[0];
  return {
    id: newId('s'), date: todayISO(), channelId: channel?.id || '', items: [blankItem(product, unitFor(product, channel))],
    fees: null, shipping: null, shipCharged: null, number: '', buyer: '', notes: '', files: [],
  };
}

/** Lays what the reader found over the form, without touching anything already typed. */
export function fillSale(draft, fields, touched = new Set()) {
  const next = { ...draft };
  for (const key of ['channelId', 'date', 'number', 'shipping', 'shipCharged']) {
    const value = fields[key];
    if (touched.has(key) || value === null || value === undefined || value === '') continue;
    next[key] = value;
  }
  if (typeof fields.fees === 'number' && !touched.has('fees')) next.fees = fields.fees;
  if (fields.items?.length && !touched.has('items')) {
    const channel = placeOf(next.channelId);
    next.items = fields.items.map((i) => reprice({ ...blankItem(i.product, unitFor(i.product, channel)), qty: i.qty }, { total: i.total }));
  }
  return next;
}

/** What already has something in it. A second screenshot leaves these alone. */
const filledIn = (draft) =>
  Object.keys(draft).filter((key) => (key === 'items' ? draft.items.some((i) => i.product || i.total) : key !== 'fees' && draft[key] !== null && draft[key] !== ''));

/** The products most worth offering first: in stock, most recently sold on top. */
function choices({ products, derived }) {
  return products
    .map((product) => ({ product, info: derived.products[product.id] }))
    .filter(({ info }) => info.onHand > 0 || info.onTheWay > 0)
    .sort((a, b) => (b.info.lastSaleDate || '').localeCompare(a.info.lastSaleDate || '') || b.info.onHand - a.info.onHand)
    .slice(0, 6);
}

const recordOf = ({ items, ...draft }, fees) => ({
  ...draft,
  fees,
  shipping: draft.shipping || 0,
  shipCharged: draft.shipCharged || 0,
  items: items.filter((i) => i.product).map((i) => ({ id: i.id, productId: i.product.id, unit: i.unit, qty: i.qty || 0, total: i.total || 0 })),
});

export function SaleForm({ onClose, prefill, file, ...from }) {
  const app = snapshot();
  const { state, channels } = app;
  const isNew = !from.id;
  const wide = useWide();
  const [touched] = useState(() => new Set(isNew ? [] : ['unit']));
  const first = useMemo(() => {
    const blank = draftFrom(from);
    return prefill ? { ...fillSale(blank, prefill.fields), files: prefill.files || [] } : blank;
  }, []);
  const [draft, setDraft] = useState(first);
  const hasNumbers = useRef(!isNew || !!prefill?.fields.items.length);
  const usualFee = (d) => estimateFee(placeOf(d.channelId), sum(d.items, (i) => i.total) + (d.shipCharged || 0));
  // The usual fee keeps up with the place and the price. A fee that was typed or read stays as it is.
  const [manualFee, setManualFee] = useState(() => {
    const known = isNew ? first.fees !== null : first.fees !== usualFee(first);
    if (known) touched.add('fees');
    return known;
  });
  const [read, setRead] = useState(prefill?.fields?.items?.length > 0);
  const [more, setMore] = useState(!isNew);
  const [tried, setTried] = useState(false);

  const channel = placeOf(draft.channelId);
  const goods = sum(draft.items, (i) => i.total);
  const fees = manualFee ? draft.fees || 0 : usualFee(draft);

  const set = (patch) => {
    Object.keys(patch).forEach((k) => touched.add(k));
    setDraft((d) => ({ ...d, ...patch }));
  };
  const setItem = (id, patch) => {
    touched.add('items');
    setDraft((d) => ({
      ...d,
      items: d.items.map((i) => {
        if (i.id !== id) return i;
        const next = reprice(i, patch);
        if ('product' in patch && !touched.has('unit')) next.unit = unitFor(next.product, placeOf(d.channelId));
        if (next.product && next.product.packs <= 1) next.unit = 'item';
        return next;
      }),
    }));
  };
  const pickChannel = (channelId) => {
    set({ channelId });
    if (!touched.has('unit')) {
      const next = placeOf(channelId);
      setDraft((d) => ({ ...d, items: d.items.map((i) => ({ ...i, unit: unitFor(i.product, next) })) }));
    }
  };

  const record = recordOf(draft, fees);
  const newProducts = draft.items.map((i) => i.product).filter((p) => p && (!state.products[p.id] || state.products[p.id].deleted));
  const result = preview([...newProducts.map((p) => ['products', p]), ['sales', record]]).sales[draft.id];
  const ready = record.items.length > 0 && goods > 0;
  const missing = result.missingPacks > 0 && draft.items.some((i) => i.product);
  const twin = isNew && draft.number && live(state.sales).find((s) => s.id !== draft.id && s.number === draft.number.trim());

  const save = () => {
    setTried(true);
    const items = draft.items.filter((i) => i.product || i.total);
    if (!items.length || items.some((i) => !i.product || !(i.qty > 0) || i.total === null) || !isISO(draft.date) || !draft.channelId) {
      requestAnimationFrame(() => document.querySelector('dialog[open] .invalid input, dialog[open] .row-error input')?.focus());
      return;
    }
    const undo = commit([
      ...newProducts.map((p) => ['products', p]),
      ['sales', { ...record, number: draft.number.trim(), buyer: (draft.buyer || '').trim(), notes: (draft.notes || '').trim() }],
    ]);
    if (isNew) setSettings({ lastChannel: draft.channelId });
    onClose();
    const made = result.profit;
    toast(!isNew ? 'Changes saved' : made === null ? 'Sale saved' : made >= 0 ? `Sale saved. You made ${money(made)}` : `Sale saved. You lost ${money(-made)}`, { action: 'Undo', onAction: undo });
    if (isNew && wide) go(`/sales/${draft.id}`);
  };

  const offered = choices(app);
  const lastPrice = (item) => {
    if (!item.product || item.total !== null) return null;
    const info = app.derived.products[item.product.id];
    return info?.byChannel[draft.channelId]?.last[item.unit] ?? info?.sale[item.unit]?.last ?? null;
  };

  return html`<${Sheet}
    title=${isNew ? 'New sale' : 'Edit sale'}
    size="wide"
    onSubmit=${save}
    dirty=${JSON.stringify(draft) !== JSON.stringify(first) || !!prefill}
    footer=${html`<div class="foot-sum">
        <span>${!ready ? 'Profit' : result.profit === null ? 'Profit' : result.profit < 0 ? 'You lose' : 'You make'}</span>
        <strong>${ready ? html`<${Profit} value=${result.profit === null ? null : Math.abs(result.profit) * (result.profit < 0 ? -1 : 1)} plain />` : html`<span class="faint">$0.00</span>`}</strong>
      </div>
      <${Button} kind="blue" size="l" type="submit">${isNew ? 'Save sale' : 'Save'}<//>`}
  >
    <div class="form-split">
      <div class="form-side">
        <${ReceiptBox}
          kind="sale"
          files=${draft.files}
          start=${file}
          onFiles=${(change) => setDraft((d) => ({ ...d, files: change(d.files) }))}
          onRead=${(fields, empty) => {
            if (empty) return;
            const second = hasNumbers.current;
            hasNumbers.current = true;
            if (!second) setRead(true);
            const skip = new Set(touched);
            setDraft((d) => fillSale(d, fields, second ? new Set([...skip, ...filledIn(d)]) : skip));
            if (typeof fields.fees === 'number') {
              touched.add('fees');
              setManualFee(true);
            }
            if (fields.number || fields.shipCharged) setMore(true);
          }}
        />
      </div>
      <div class="form-main">
        ${read &&
        html`<p class="note"><${Icon} name="done" size=${18} /><span>Filled in from your screenshot. Give it a quick check.${prefill?.scanned && html` <button type="button" class="link" onClick=${() => {
          onClose();
          openAs('order', prefill);
        }}>It\u2019s an order</button>`}</span></p>`}
        ${twin && html`<p class="note note-warn"><${Icon} name="warning" size=${18} /> You already saved this sale on ${shortDate(twin.date)}.</p>`}

        <${Group} title="What sold">
          ${draft.items.map((item, n) => {
            const last = lastPrice(item);
            const need = tried && (!item.product || item.total === null);
            return html`<div key=${item.id} class="item">
              ${!item.product && n === 0 && offered.length > 0 && draft.items.length === 1
                ? html`<div class="offer">
                    ${offered.map(
                      ({ product, info }) => html`<button type="button" class="offer-item" key=${product.id} onClick=${() => {
                        setItem(item.id, { product });
                        // On a computer, go straight on to typing the price.
                        if (wide) requestAnimationFrame(() => document.querySelector('dialog[open] .cell-main input')?.focus());
                      }}>
                        <${Tile} product=${product} /><span>${product.name}<small>${info.onHand ? `${stockText(info.onHand, product)} left` : 'On the way'}</small></span>
                      </button>`,
                    )}
                  </div>
                  <${ProductPicker} value=${null} label="Something else" invalid=${tried} onChange=${(product) => setItem(item.id, { product })} />`
                : html`<${ProductPicker} value=${item.product} invalid=${tried && !item.product} onChange=${(product) => setItem(item.id, { product })} />`}
              ${item.product &&
              html`<div class="sold">
                ${item.product.packs > 1 &&
                html`<${Segmented} label="Sold as" value=${item.unit} options=${[{ id: 'item', label: `Whole ${typeOf(item.product).one}` }, { id: 'pack', label: 'Single packs' }]}
                  onChange=${(unit) => {
                    touched.add('unit');
                    setItem(item.id, { unit });
                  }} />`}
                <div class="how-many">How many<${Stepper} value=${item.qty} min=${1} label=${`How many ${item.unit === 'pack' ? 'packs' : unitNoun(item.product, 2)}`} onChange=${(qty) => setItem(item.id, { qty })} /></div>
              </div>
              <div class="cells">
                ${item.qty > 1 && html`<label class="cell"><span>Each</span><${MoneyInput} value=${item.each} onChange=${(each) => setItem(item.id, { each })} /></label>`}
                <label class=${cx('cell cell-main', need && 'invalid')}><span>${item.qty > 1 ? 'Total' : 'Sold for'}</span><${MoneyInput} value=${item.total} onChange=${(price) => setItem(item.id, item.qty === 1 ? { each: price } : { total: price })} /></label>
              </div>
              ${last !== null && html`<button type="button" class="hint-btn" onClick=${() => setItem(item.id, { each: last })}>Last time: ${money(last)}${item.qty > 1 ? ' each' : ''}. Tap to use it.</button>`}`}
              ${draft.items.length > 1 &&
              html`<${IconButton} icon="close" size=${16} class="item-remove" label=${`Remove ${item.product?.name || 'this product'}`}
                onClick=${() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }))} />`}
            </div>`;
          })}
          ${draft.items[draft.items.length - 1].product &&
          html`<button type="button" class="row row-button" onClick=${() => setDraft((d) => ({ ...d, items: [...d.items, blankItem(null, unitFor(null, channel))] }))}>
            <${Icon} name="plus" size=${18} stroke=${2} /> Add another product
          </button>`}
        <//>
        ${missing &&
        html`<p class="note note-warn"><${Icon} name="warning" size=${18} /> ${result.costKnown
          ? `That\u2019s ${plural(result.missingPacks, 'pack')} more than you have. You can still save it. The cost is a guess until you add the order.`
          : 'There\u2019s no order for this product yet. Add one and Packs will work out your profit.'}</p>`}

        <section class="group-wrap">
          <div class="group-head"><h3>Where</h3></div>
          <${Chips} label="Where it sold" value=${draft.channelId} onChange=${pickChannel} options=${channels.map((c) => ({ id: c.id, label: c.name }))} />
        </section>

        <${Group}>
          <${DateRow} label="Date sold" value=${draft.date} max=${addDays(todayISO(), 1)} onChange=${(date) => set({ date })} />
          <${MoneyRow} label=${channel ? `${channel.name} fees` : 'Fees'}
            hint=${manualFee ? '' : channel?.feePct || channel?.feeFixed ? 'Estimated' : 'None expected'}
            value=${manualFee ? draft.fees : fees}
            onChange=${(value) => {
              setManualFee(true);
              set({ fees: value });
            }} />
          <${MoneyRow} label="Shipping you paid" value=${draft.shipping} onChange=${(shipping) => set({ shipping })} />
          ${!more && html`<button type="button" class="row row-button" onClick=${() => setMore(true)}><${Icon} name="plus" size=${18} stroke=${2} /> Buyer, order number, notes</button>`}
        <//>
        ${more &&
        html`<${Group} title="Details">
          <${MoneyRow} label="Shipping the buyer paid" value=${draft.shipCharged} onChange=${(shipCharged) => set({ shipCharged })} />
          <${TextRow} label="Order number" placeholder="Optional" value=${draft.number} onChange=${(number) => set({ number })} />
          <${TextRow} label="Buyer" placeholder="Optional" value=${draft.buyer} onChange=${(buyer) => set({ buyer })} />
          <textarea rows="2" aria-label="Notes" placeholder="Notes" value=${draft.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea>
        <//>`}
        ${ready &&
        result.profit !== null &&
        html`<p class="quiet sum-note">
          ${money(result.revenue)} in${result.cost ? `, minus ${money(result.cost)} you paid for it` : ''}${result.fees ? `, ${money(result.fees)} in fees` : ''}${result.shipping ? `, ${money(result.shipping)} shipping` : ''}.
        </p>`}
      </div>
    </div>
  <//>`;
}
