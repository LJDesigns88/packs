// Moving packs between places, and counting what's left in a vending machine.

import { html, useState } from '../../lib/preact.js';
import { packsOf, HOME, KEPT, LOST, estimateFee } from '../core/engine.js';
import { stockText, unitNoun } from '../core/catalog.js';
import { money, plural, sum, todayISO } from '../core/format.js';
import { commit, newId, snapshot } from '../store.js';
import { Button, DateRow, Group, Icon, MoneyInput, Row, Segmented, SelectRow, Stepper, Tile } from '../ui/parts.js';
import { ProductPicker } from '../ui/product-picker.js';
import { Sheet, openSheet, toast } from '../ui/sheet.js';

export const placeName = (id, channels) =>
  id === HOME ? 'At home' : id === KEPT ? 'Kept for yourself' : id === LOST ? 'Lost or damaged' : channels[id]?.name || 'Somewhere else';

export const openMove = (props = {}) => openSheet((close) => html`<${MoveForm} ...${props} onClose=${close} />`);
export const openCount = (channelId) => openSheet((close) => html`<${CountForm} channelId=${channelId} onClose=${close} />`);

function MoveForm({ product: start = null, from: startFrom = HOME, to: startTo, onClose }) {
  const { state, channels, derived } = snapshot();
  const holders = channels.filter((c) => c.holds);
  const [product, setProduct] = useState(start);
  const [unit, setUnit] = useState('item');
  const [qty, setQty] = useState(1);
  const [from, setFrom] = useState(startFrom);
  const [to, setTo] = useState(startTo || holders[0]?.id || KEPT);
  const [date, setDate] = useState(todayISO());

  const info = product && derived.products[product.id];
  const available = info?.places[from] || 0;
  const size = unit === 'pack' ? 1 : packsOf(product);
  const enough = (qty || 0) * size <= available + 1e-6;
  const places = [{ id: HOME, label: 'At home' }, ...holders.map((c) => ({ id: c.id, label: c.name }))];
  const save = () => {
    if (!product || !qty || from === to || !enough) return;
    const known = state.products[product.id];
    const undo = commit([...(!known || known.deleted ? [['products', product]] : []), ['moves', { id: newId('m'), date, productId: product.id, qty, unit: product.packs > 1 ? unit : 'item', from, to }]]);
    onClose();
    toast(to === LOST || to === KEPT ? 'Saved' : `Moved to ${placeName(to, state.channels)}`, { action: 'Undo', onAction: undo });
  };
  return html`<${Sheet} title="Move stock" onSubmit=${save} dirty=${qty !== 1}
    footer=${html`<div class="foot-sum"><span>${product ? placeName(from, state.channels) : ''}</span><strong class="foot-small">${product ? stockText(available, product) : ''}</strong></div>
      <${Button} kind="blue" size="l" type="submit" disabled=${!product || !qty || from === to || !enough}>Move<//>`}>
    <${Group} title="Product">
      <div class="item">
        <${ProductPicker} value=${product} onChange=${setProduct} />
        ${product &&
        html`<div class="sold">
          ${product.packs > 1 && html`<${Segmented} label="Count in" value=${unit} onChange=${setUnit} options=${[{ id: 'item', label: `Whole ${unitNoun(product, 2)}` }, { id: 'pack', label: 'Single packs' }]} />`}
          <div class="how-many">How many<${Stepper} value=${qty} min=${1} label="How many" onChange=${setQty} /></div>
        </div>`}
      </div>
    <//>
    ${product && !enough && html`<p class="note note-warn"><${Icon} name="warning" size=${18} /> Only ${stockText(available, product).toLowerCase()} there.</p>`}
    <${Group}>
      <${SelectRow} label="From" value=${from} options=${places} onChange=${setFrom} />
      <${SelectRow} label="To" value=${to} onChange=${setTo}
        options=${[...places, { id: KEPT, label: 'Keep for yourself' }, { id: LOST, label: 'Lost or damaged' }].filter((p) => p.id !== from)} />
      <${DateRow} label="Date" value=${date} max=${todayISO()} onChange=${setDate} />
    <//>
    ${to === KEPT && html`<p class="group-foot">It leaves your stock. It doesn\u2019t count as a sale or a loss.</p>`}
    ${to === LOST && html`<p class="group-foot">What you paid for it is taken off your profit.</p>`}
  <//>`;
}

/** Type what's left in the machine. Packs works out what sold, and tops it up from home. */
function CountForm({ channelId, onClose }) {
  const { state, channels, products, derived } = snapshot();
  const channel = channels.find((c) => c.id === channelId) || channels.find((c) => c.holds);
  const id = channel.id;
  const start = () =>
    products
      .map((product) => ({ product, info: derived.products[product.id] }))
      .filter(({ info }) => info.places[id] > 0 || info.byChannel[id])
      .map(({ product, info }) => ({
        product,
        expected: info.places[id] || 0,
        left: info.places[id] || 0,
        add: 0,
        price: info.byChannel[id]?.last.pack ?? info.sale.pack?.last ?? null,
      }));
  const [rows, setRows] = useState(start);
  const [date, setDate] = useState(todayISO());
  const [tried, setTried] = useState(false);
  const change = (pid, patch) => setRows((list) => list.map((r) => (r.product.id === pid ? { ...r, ...patch } : r)));

  const soldOf = (r) => Math.max(0, r.expected - (r.left ?? r.expected));
  const money_ = sum(rows, (r) => soldOf(r) * (r.price || 0));
  const soldPacks = sum(rows, soldOf);
  const fees = estimateFee(channel, money_);
  const noPrice = rows.some((r) => soldOf(r) > 0 && r.price === null);
  const nothing = !soldPacks && !rows.some((r) => r.add > 0 || r.left > r.expected);

  const save = () => {
    setTried(true);
    if (noPrice || nothing) return;
    const changes = rows.map((r) => r.product).filter((p) => !state.products[p.id] || state.products[p.id].deleted).map((p) => ['products', p]);
    const sold = rows.filter((r) => soldOf(r) > 0);
    const saleId = sold.length ? newId('s') : null;
    if (saleId) {
      changes.push(['sales', {
        id: saleId, date, channelId: id, source: 'count', fees, shipping: 0, shipCharged: 0, number: '', buyer: '', notes: '', files: [],
        items: sold.map((r) => ({ id: newId('i'), productId: r.product.id, unit: r.product.packs > 1 ? 'pack' : 'item', qty: soldOf(r), total: Math.round(soldOf(r) * r.price * 100) / 100 })),
      }]);
    }
    for (const r of rows) {
      const extra = Math.max(0, (r.left ?? r.expected) - r.expected) + (r.add || 0);
      if (extra > 0) changes.push(['moves', { id: newId('m'), date, productId: r.product.id, qty: extra, unit: 'pack', from: HOME, to: id }]);
    }
    changes.push(['visits', { id: newId('v'), channelId: id, date, saleId, lines: rows.map((r) => ({ productId: r.product.id, expected: r.expected, left: r.left ?? r.expected, added: r.add || 0, price: r.price })) }]);
    const undo = commit(changes);
    onClose();
    toast(soldPacks ? `${plural(soldPacks, 'pack')} sold for ${money(money_)}` : 'Machine updated', { action: 'Undo', onAction: undo });
  };

  return html`<${Sheet} title=${`Count ${channel.name.toLowerCase()}`} onSubmit=${save} dirty=${!nothing}
    footer=${html`<div class="foot-sum"><span>${soldPacks ? `${plural(soldPacks, 'pack')} sold` : 'Nothing sold yet'}</span><strong>${money(money_)}</strong></div>
      <${Button} kind="blue" size="l" type="submit" disabled=${nothing}>Save count<//>`}>
    <p class="sheet-text">Type how many packs are left. Packs works out what sold and logs it for you.</p>
    ${rows.map((r) => {
      const home = derived.products[r.product.id]?.places[HOME] || 0;
      const sold = soldOf(r);
      return html`<${Group} key=${r.product.id} footer=${r.add > home ? html`<span class="warn">You only have ${stockText(home, r.product).toLowerCase()} at home.</span>` : ''}>
        <div class="row count-name"><${Tile} product=${r.product} /><span>${r.product.name}<small>${r.expected ? `Should have ${plural(r.expected, 'pack')}` : 'Empty'}</small></span>${sold > 0 && html`<b>${sold} sold</b>`}</div>
        <${Row} label="Packs left now">${(rid) => html`<${Stepper} id=${rid} label="Packs left now" value=${r.left} onChange=${(left) => change(r.product.id, { left })} />`}<//>
        <${Row} label="Price per pack" error=${tried && sold > 0 && r.price === null ? 'Add the price so Packs can log the sale.' : ''}>${(rid) => html`<${MoneyInput} id=${rid} value=${r.price} onChange=${(price) => change(r.product.id, { price })} />`}<//>
        <${Row} label="Packs you\u2019re adding" hint=${home ? `${stockText(home, r.product)} at home` : 'None at home'}>${(rid) => html`<${Stepper} id=${rid} label="Packs added" value=${r.add} onChange=${(add) => change(r.product.id, { add })} />`}<//>
      <//>`;
    })}
    <${Group} title=${rows.length ? 'Put in something else' : 'Put in your first product'}>
      <div class="item"><${ProductPicker} key=${rows.length} value=${null} label="Add a product to the machine" onChange=${(product) =>
        !rows.some((r) => r.product.id === product.id) && setRows([...rows, { product, expected: 0, left: 0, add: 0, price: null }])} /></div>
    <//>
    <${Group}><${DateRow} label="Date" value=${date} max=${todayISO()} onChange=${setDate} /><//>
  <//>`;
}
