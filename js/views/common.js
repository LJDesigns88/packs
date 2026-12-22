// Pieces shared by the main screens.

import { html, useEffect, useRef, useState } from '../../lib/preact.js';
import { monthKey, monthName } from '../core/format.js';
import { unitNoun } from '../core/catalog.js';
import { href } from '../ui/nav.js';
import { Button, Icon, cx, useWide } from '../ui/parts.js';
import { openOrder } from './order-form.js';
import { openSale } from './sale-form.js';

/** The big title at the top. On a phone it shrinks into a bar once you scroll past it. */
export function PageHead({ title, sub, children, back }) {
  const wide = useWide();
  const mark = useRef();
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (wide || !mark.current) return undefined;
    const watch = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { rootMargin: '-54px 0px 0px' });
    watch.observe(mark.current);
    return () => watch.disconnect();
  }, [wide]);
  useEffect(() => {
    document.title = title === 'Overview' ? 'Packs' : `${title} \u00b7 Packs`;
  }, [title]);
  return html`${!wide &&
    html`<div class=${cx('mini-bar', (away || back) && 'show')}>
      ${back && html`<a class="back" href=${href(back.path)}><${Icon} name="left" size=${22} stroke=${2.2} />${back.label}</a>`}
      <span class=${cx('mini-title', away && 'show')} aria-hidden="true">${title}</span>
    </div>`}
    <header class="page-head">
      <div ref=${mark}><h1>${title}</h1>${sub && html`<p>${sub}</p>`}</div>
      <div class="page-actions">
        ${children}
        ${wide &&
        html`<${Button} icon="plus" title="New order (N)" onClick=${() => openOrder()}>New order<//>
          <${Button} kind="blue" icon="plus" title="New sale (S)" onClick=${() => openSale()}>New sale<//>`}
      </div>
    </header>`;
}

/** A list with the selected item beside it. On a phone, one at a time. */
export function Split({ title, sub, actions, id, base, list, detail, empty }) {
  const wide = useWide();
  if (empty) return html`<div class="page"><${PageHead} title=${title}>${actions}<//>${empty}</div>`;
  if (!wide) {
    return id
      ? html`<div class="page page-detail"><div class="mini-bar show"><a class="back" href=${href(base)}><${Icon} name="left" size=${22} stroke=${2.2} />${title}</a></div>${detail}</div>`
      : html`<div class="page"><${PageHead} title=${title} sub=${sub}>${actions}<//>${list}</div>`;
  }
  return html`<div class="page page-split">
    <${PageHead} title=${title} sub=${sub}>${actions}<//>
    <div class="split-view">
      <div class="split-list">${list}</div>
      <div class="split-detail" key=${id} tabindex="-1">${detail || html`<p class="quiet center">Pick one from the list.</p>`}</div>
    </div>
  </div>`;
}

function byMonth(records) {
  const groups = [];
  for (const r of records) {
    const key = monthKey(r.date);
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, name: monthName(r.date), records: [] });
    groups[groups.length - 1].records.push(r);
  }
  return groups;
}

const PART = 120;
const loaded = {}; // how far each list was opened, so going back lands where you were

/** Records grouped by month, newest first. A long list loads more rows as you scroll. */
export function MonthList({ name, records, selected, total, row }) {
  const [limit, setLimit] = useState(loaded[name] || PART);
  const end = useRef();
  const count = Math.max(limit, records.findIndex((r) => r.id === selected) + 1);
  const more = count < records.length;
  useEffect(() => {
    if (!more) return undefined;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setLimit((loaded[name] = count + PART)), {
      root: end.current.closest('.split-list'),
      rootMargin: '1000px 0px',
    });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [more, count]);
  let left = count;
  return html`${byMonth(records).map((month) => {
      const rows = month.records.slice(0, Math.max(0, left));
      left -= rows.length;
      return rows.length > 0 && html`<section class="month" key=${month.key}><h2>${month.name}<span>${total(month.records)}</span></h2>${rows.map(row)}</section>`;
    })}
    ${more && html`<div ref=${end}></div>`}`;
}

export const productOf = (state, id) => state.products[id] || { id, name: 'Removed product', packs: 1, type: '', set: '' };

/** "10 bundles" or "3 packs" for one line of an order or sale. */
export const countOf = (item, product) =>
  item.unit === 'pack' && product.packs > 1 ? `${item.qty} ${item.qty === 1 ? 'pack' : 'packs'}` : `${item.qty} ${unitNoun(product, item.qty)}`;

/** A short title for something with several products. */
export function titleOf(items, state) {
  if (!items?.length) return 'No products';
  const first = productOf(state, items[0].productId);
  return items.length === 1 ? first.name : `${first.name} and ${items.length - 1} more`;
}
