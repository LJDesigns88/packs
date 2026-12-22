// Charts, product numbers, reports and the full history.

import { html, useMemo, useState } from '../../lib/preact.js';
import { normalize, stockText, typeOf } from '../core/catalog.js';
import { KEPT, LOST, live } from '../core/engine.js';
import { toCSV } from '../core/export.js';
import { longDate, money, number, percent, plural, shortDate, sum } from '../core/format.js';
import { RANGES, buckets, bySupplier, byWeekday, facts, groupBy, monthlyReport, pick, rangeDates, series, stockValue, timeline, totals, wholeOrPacks, yearsIn } from '../core/stats.js';
import { useApp } from '../store.js';
import { go, href } from '../ui/nav.js';
import { BarList, ChartCard, ColumnChart, LineChart, PairBars, SplitBar } from '../ui/charts.js';
import { Button, Empty, Icon, Profit, SearchField, Segmented, Stat, download } from '../ui/parts.js';
import { PageHead, countOf, productOf, titleOf } from './common.js';
import { openOrder } from './order-form.js';
import { channelName } from './sales.js';
import { placeName } from './stock-forms.js';

const TABS = [{ id: 'charts', label: 'Charts' }, { id: 'products', label: 'Products' }, { id: 'reports', label: 'Reports' }, { id: 'history', label: 'History' }];
const days = (n) => `${number(n)} ${Math.round(n) === 1 ? 'day' : 'days'}`;
const cash = (n) => (n === null ? '\u2013' : money(n));
const share = (n) => (n === null ? '\u2013' : percent(n));
/** Nothing instead of $0 when none of these sales have a cost yet. */
const profitOf = (t) => (t.unknownSales && t.margin === null ? null : t.profit);

/** Profit starts with what you paid, so this says which sales are still missing that. */
function NoCost({ app, sold }) {
  const open = sold.filter((s) => s.profit === null);
  if (!open.length) return null;
  const count = new Set(open.map((s) => s.saleId)).size;
  return html`<div class="banner"><${Icon} name="warning" size=${22} />
    <span><strong>No cost yet for ${plural(count, 'sale')}</strong><small>Add the ${count === 1 ? 'order it came from, and its' : 'orders they came from, and their'} profit counts here too.</small></span>
    <${Button} onClick=${() => openOrder({ product: productOf(app.state, open[0].productId) })}>Add order<//></div>`;
}

const Pick = ({ label, value, onChange, options }) => html`<span class="select select-pill"><select aria-label=${label} value=${value} onChange=${(e) => onChange(e.target.value)}>
  ${options.map((o) => html`<option key=${o.id} value=${o.id} selected=${o.id === value}>${o.label}</option>`)}
</select><${Icon} name="updown" size=${14} stroke=${2} /></span>`;

function Charts({ app, all, filter, range }) {
  const { from, to } = range;
  const scoped = pick(all, { ...filter, from, to });
  const t = totals(scoped);
  const slices = buckets(from, to);
  const bars = series(pick(all, filter), slices);
  const each = slices.length && slices[0].start === slices[0].end ? 'day' : slices[0]?.long.includes('\u2013') ? 'week' : 'month';
  const running = useMemo(() => timeline(pick(all, filter), from, to).map((p) => ({ label: shortDate(p.date, app.today), value: p.value })), [all, filter, from, to]);
  const places = groupBy(scoped, 'channelId');
  const products = groupBy(scoped, 'productId').filter((p) => p.sales);
  const gone = live(app.state.moves).filter((m) => (m.to === KEPT || m.to === LOST) && (!filter.productId || m.productId === filter.productId)).map((m) => ({ date: m.date, cost: app.derived.moves[m.id]?.cost || 0 }));
  const held = filter.channelId ? [] : stockValue(pick(all, { productId: filter.productId }), gone, slices);
  const week = byWeekday(scoped);
  const best = week.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  const name = (id) => productOf(app.state, id).name;
  const top = filter.productId || products[0]?.key;
  const product = top && productOf(app.state, top);
  const prices = !top ? [] : scoped.sold.filter((s) => s.productId === top && s.unit !== 'pack' && s.qty).sort((a, b) => a.date.localeCompare(b.date));
  const wait = products.map((p) => ({ key: p.key, label: name(p.key), value: p.daysToSell })).filter((p) => p.value !== null).sort((a, b) => a.value - b.value);
  const pairs = wholeOrPacks(scoped, (id) => productOf(app.state, id).packs).slice(0, 5);
  const suppliers = filter.channelId ? [] : bySupplier(scoped, all);
  const parts = [
    { name: 'What you paid for it', value: t.cost, color: 'var(--c-gray-3)', ink: '#fff' },
    { name: 'Selling fees', value: t.fees, color: 'var(--c-gray)', ink: '#000' },
    { name: 'Shipping', value: t.shipping, color: 'var(--c-gray-1)', ink: '#000' },
    t.lost > 0 && { name: 'Lost or damaged', value: t.lost, color: 'var(--c-red)', ink: '#000' },
    t.unknownSales > 0 && { name: 'Cost not known yet', value: t.unknown, color: 'var(--c-blue)', ink: '#000' },
    { name: 'Profit', value: Math.max(0, t.profit), color: 'var(--c-green)', ink: '#000' },
  ].filter(Boolean);

  if (!scoped.sold.length && !scoped.bought.length) return html`<p class="quiet center tall">Nothing here for this time range. Try a longer one.</p>`;
  return html`
    <${NoCost} app=${app} sold=${scoped.sold} />
    <div class="stats stats-6">
      <${Stat} label="Profit" value=${money(t.profit)} tone=${t.profit < 0 ? 'loss' : t.profit > 0 && 'gain'} sub=${t.sales > t.unknownSales ? `${money(t.profit / (t.sales - t.unknownSales))} a sale` : ''} />
      <${Stat} label="Sales" value=${money(t.revenue)} sub=${plural(t.sales, 'sale')} />
      ${!filter.channelId && html`<${Stat} label="Paid for orders" value=${money(t.spent)} sub=${plural(t.orders, 'order')} />`}
      <${Stat} label="You keep" value=${share(t.margin)} sub="Of every sale" />
      <${Stat} label="Made on each $1" value=${t.roi === null ? '\u2013' : money(t.roi)} sub="Profit per dollar of cost" />
      <${Stat} label="Time to sell" value=${t.daysToSell === null ? '\u2013' : days(t.daysToSell)} sub="From arriving to sold" />
    </div>
    <div class="charts">
      <${ChartCard} wide title="Profit" note=${`By ${each}`} table=${{ head: ['Period', 'Profit'], rows: [...bars].reverse().map((b) => [b.long, money(b.profit)]) }}>
        <${ColumnChart} data=${bars} series=${[{ key: 'profit', name: 'Profit', color: 'var(--c-green)', negative: 'var(--c-red)' }]} summary=${`Profit by ${each}, ${money(t.profit)} in total`} />
      <//>
      ${!filter.channelId &&
      html`<${ChartCard} title="Money in and out" note=${`By ${each}`} legend=${[{ name: 'Sales', color: 'var(--c-blue)' }, { name: 'Paid for orders', color: 'var(--c-gray)' }]}
        table=${{ head: ['Period', 'Sales', 'Paid for orders'], rows: [...bars].reverse().map((b) => [b.long, money(b.revenue), money(b.spent)]) }}>
        <${ColumnChart} data=${bars} height=${220} series=${[{ key: 'revenue', name: 'Sales', color: 'var(--c-blue)' }, { key: 'spent', name: 'Paid for orders', color: 'var(--c-gray)' }]} summary=${`${money(t.revenue)} in, ${money(t.spent)} out`} />
      <//>`}
      <${ChartCard} title="Profit adding up" note="Running total" table=${{ head: ['Date', 'Total so far'], rows: [...running].reverse().filter((_, i) => i % Math.max(1, Math.ceil(running.length / 30)) === 0).map((p) => [p.label, money(p.value)]) }}>
        <${LineChart} points=${running} height=${220} name="Profit so far" color="var(--c-green)" summary=${`Running profit reaching ${money(t.profit)}`} />
      <//>
      ${!filter.channelId &&
      html`<${ChartCard} title="Where you make money" note="Profit by place" table=${{ head: ['Place', 'Sales', 'Fees', 'Profit', 'You keep'], rows: places.map((p) => [channelName(app.state, p.key), money(p.revenue), money(p.fees), cash(profitOf(p)), share(p.margin)]) }}>
        <${BarList} color="var(--c-green)" rows=${places.map((p) => ({ key: p.key, label: channelName(app.state, p.key), value: profitOf(p), sub: `${plural(p.sales, 'sale')}, ${money(p.revenue)} in${p.margin === null ? '' : `, you keep ${percent(p.margin)}`}` }))} empty="No sales in this time range." />
      <//>`}
      ${!filter.productId &&
      html`<${ChartCard} title="What makes you money" note="Profit by product" table=${{ head: ['Product', 'Sales', 'Profit', 'You keep'], rows: products.map((p) => [name(p.key), money(p.revenue), cash(profitOf(p)), share(p.margin)]) }}>
        <${BarList} color="var(--c-green)" rows=${products.slice(0, 7).map((p) => ({ key: p.key, label: name(p.key), value: profitOf(p), sub: `${[p.items && `${p.items} whole`, p.packs && plural(p.packs, 'single pack')].filter(Boolean).join(', ')} sold` }))} empty="No sales in this time range." />
      <//>`}
      ${pairs.length > 0 &&
      html`<${ChartCard} title="Whole, or opened up?" note="Profit from one bundle or box, after fees" legend=${[{ name: 'Sold whole', color: 'var(--c-blue)' }, { name: 'Sold as single packs', color: 'var(--c-gray)' }]}
        table=${{ head: ['Product', 'Sold whole', 'As single packs'], rows: pairs.map((p) => [name(p.key), money(p.whole), money(p.packs)]) }}>
        <${PairBars} names=${['Sold whole', 'Sold as single packs']} rows=${pairs.map((p) => ({ key: p.key, label: name(p.key), values: [p.whole, p.packs], sub: Math.abs(p.whole - p.packs) < 1 ? 'About the same either way' : `${money(Math.abs(p.whole - p.packs))} more ${p.whole > p.packs ? 'sold whole' : 'as single packs'}` }))} />
      <//>`}
      ${t.revenue > 0 &&
      html`<${ChartCard} title="Where your sales money goes" note=${`${money(t.revenue)} in sales`} table=${{ head: ['Part', 'Amount', 'Share'], rows: parts.map((p) => [p.name, money(p.value), percent(p.value / t.revenue)]) }}>
        <${SplitBar} parts=${parts} total=${t.revenue} />
      <//>`}
      ${prices.length > 1 &&
      html`<${ChartCard} title="What you pay and what it sells for" note=${`${product.name}, whole ${typeOf(product).one}`} legend=${[{ name: 'Sold for', color: 'var(--c-blue)' }, { name: 'Cost you', color: 'var(--c-gray)' }]}
        table=${{ head: ['Date', 'Sold for', 'Cost you'], rows: [...prices].reverse().map((s) => [shortDate(s.date, app.today), money(s.each), money(s.costEach)]) }}>
        <${LineChart} height=${220} name="Sold for" points=${prices.map((s) => ({ label: shortDate(s.date, app.today), value: s.each, cost: s.costKnown ? s.costEach : null }))} extra=${{ key: 'cost', name: 'Cost you', color: 'var(--c-gray)' }} summary="Selling price and cost over time" />
      <//>`}
      ${held.length > 1 &&
      html`<${ChartCard} title="Money in stock" note="At what you paid, on the way included" table=${{ head: ['Period', 'In stock and on the way'], rows: [...held].reverse().map((h) => [h.long, money(h.value)]) }}>
        <${LineChart} height=${220} name="In stock and on the way" points=${held} summary=${`Money in stock, now ${money(held[held.length - 1].value)}`} />
      <//>`}
      ${t.sales > 6 &&
      html`<${ChartCard} title="Best days" note=${`${{ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' }[best.label]} brings in the most`} table=${{ head: ['Day', 'Sales', 'Profit'], rows: week.map((d) => [d.label, money(d.revenue), money(d.profit)]) }}>
        <${ColumnChart} height=${220} data=${week} series=${[{ key: 'revenue', name: 'Sales', color: 'var(--c-blue)' }]} summary="Sales by day of the week" />
      <//>`}
      ${suppliers.length > 1 &&
      html`<${ChartCard} title="Your suppliers" note="Profit from what each one sent you" table=${{ head: ['Supplier', 'Paid', 'Items', 'Profit'], rows: suppliers.map((s) => [s.key, money(s.spent), number(s.items), money(s.profit)]) }}>
        <${BarList} color="var(--c-green)" rows=${suppliers.slice(0, 7).map((s) => ({ key: s.key, label: s.key, value: s.profit, sub: s.items ? `${plural(s.items, 'item')} bought for ${money(s.spent)}` : 'Nothing bought in this time' }))} />
      <//>`}
      ${wait.length > 1 &&
      html`<${ChartCard} title="How fast it sells" note="Days from arriving to sold" table=${{ head: ['Product', 'Days'], rows: wait.map((w) => [w.label, number(w.value)]) }}>
        <${BarList} rows=${wait.slice(0, 7)} format=${days} />
      <//>`}
    </div>`;
}

function Products({ app, all, filter, range }) {
  const [sort, setSort] = useState({ key: 'profit', down: true });
  const scoped = pick(all, { ...filter, ...range });
  const rows = groupBy(scoped, 'productId').map((r) => {
    const info = app.derived.products[r.key];
    const whole = scoped.sold.filter((s) => s.productId === r.key && s.unit !== 'pack');
    const packs = sum(scoped.sold.filter((s) => s.productId === r.key), (s) => s.packs);
    return {
      ...r, info, product: productOf(app.state, r.key), name: productOf(app.state, r.key).name, profit: profitOf(r),
      bought: r.boughtItems, soldPacks: packs, onHand: info?.onHand || 0, costEach: info?.trueEach ?? null,
      sells: whole.length ? sum(whole, (s) => s.total) / sum(whole, (s) => s.qty) : null,
      profitEach: packs && profitOf(r) !== null ? (sum(scoped.sold.filter((s) => s.productId === r.key && s.profit !== null), (s) => s.profit) / packs) * (info?.packs || 1) : null,
    };
  });
  const cols = [
    ['name', 'Product'], ['bought', 'Bought'], ['soldPacks', 'Sold'], ['onHand', 'In stock'], ['costEach', 'Costs you'], ['sells', 'Sells for'], ['profitEach', 'Profit each'], ['revenue', 'Sales'], ['profit', 'Profit'], ['margin', 'You keep'],
  ];
  rows.sort((a, b) => {
    const [x, y] = [a[sort.key], b[sort.key]];
    const order = typeof x === 'string' ? x.localeCompare(y) : (x ?? -Infinity) - (y ?? -Infinity);
    return sort.down ? -order : order;
  });
  const gain = (n) => (n === null ? '\u2013' : html`<${Profit} value=${n} plain />`);
  const save = () =>
    download('packs-products.csv', toCSV(['Product', 'Bought', 'Packs sold', 'Packs in stock', 'Cost each', 'Average sale price', 'Profit each', 'Sales', 'Profit', 'You keep %'],
      rows.map((r) => [r.name, r.bought, r.soldPacks, r.onHand, r.costEach, r.sells, r.profitEach, r.revenue, r.profit, r.margin === null ? null : r.margin * 100])), 'text/csv');
  if (!rows.length) return html`<p class="quiet center tall">Nothing here for this time range.</p>`;
  return html`<${NoCost} app=${app} sold=${scoped.sold} /><section class="card table-card">
    <header><div><h2>Products</h2><p>Tap a heading to sort.</p></div><${Button} size="s" icon="download" onClick=${save}>Spreadsheet<//></header>
    <div class="table-scroll" tabindex="0" role="region" aria-label="Products"><table class="table">
      <thead><tr>${cols.map(([key, label], i) => html`<th key=${key} class=${i ? 'num' : ''} aria-sort=${sort.key === key ? (sort.down ? 'descending' : 'ascending') : undefined}>
        <button type="button" onClick=${() => setSort({ key, down: sort.key === key ? !sort.down : key !== 'name' })}>${label}${sort.key === key && html`<${Icon} name="down" size=${13} stroke=${2.5} />`}</button></th>`)}</tr></thead>
      <tbody>${rows.map(
        (r) => html`<tr key=${r.key} class=${sort.down ? '' : 'up'}>
          <td><a href=${href(`/stock/${r.key}`)}>${r.name}</a></td>
          <td class="num">${number(r.bought)}</td><td class="num">${stockText(r.soldPacks, r.product)}</td><td class="num">${stockText(r.onHand, r.product)}</td>
          <td class="num">${cash(r.costEach)}</td><td class="num">${cash(r.sells)}</td><td class="num">${gain(r.profitEach)}</td>
          <td class="num">${money(r.revenue)}</td><td class="num">${gain(r.profit)}</td><td class="num">${share(r.margin)}</td>
        </tr>`,
      )}</tbody>
    </table></div>
  </section>`;
}

function Reports({ app, all }) {
  const years = yearsIn(all, app.today);
  const [year, setYear] = useState(years[0]);
  const report = monthlyReport(all, year, app.today);
  const cols = [['revenue', 'Sales'], ['fees', 'Fees'], ['shipping', 'Shipping'], ['cost', 'Cost of what sold'], ['profit', 'Profit'], ['spent', 'Paid for orders']];
  const inYear = (r) => r.date.startsWith(String(year));
  const files = [
    ['Monthly summary', () => toCSV(['Month', ...cols.map((c) => c[1])], [...report.months, { label: 'Total', ...report.total }].map((m) => [m.label, ...cols.map(([k]) => m[k])]))],
    ['Every sale', () => toCSV(['Date', 'Place', 'Product', 'Sold as', 'Quantity', 'Sale price', 'Shipping buyer paid', 'Fees', 'Shipping you paid', 'Cost', 'Profit', 'Order number', 'Buyer', 'Notes'],
      app.sales.filter(inYear).reverse().flatMap((s) => app.derived.sales[s.id].items.map((i) => [s.date, channelName(app.state, s.channelId), productOf(app.state, i.productId).name, i.unit === 'pack' ? 'Single pack' : 'Whole', i.qty, i.total, i.revenue - i.total, i.fees, i.shipping, i.costKnown ? i.cost : null, i.profit, s.number, s.buyer, s.notes])))],
    ['Every order', () => toCSV(['Date', 'Supplier', 'Order number', 'Product', 'Quantity', 'Price each', 'Line total', 'Real cost each', 'Real cost total', 'Status', 'Notes'],
      app.orders.filter(inYear).reverse().flatMap((o) => app.derived.orders[o.id].lines.map((l) => [o.date, o.supplier, o.number, productOf(app.state, l.productId).name, l.qty, l.each, l.total, l.trueEach, l.trueTotal, o.arrived ? 'Arrived' : 'On the way', o.notes])))],
  ];
  return html`<${NoCost} app=${app} sold=${all.sold.filter(inYear)} /><section class="card table-card">
      <header><div><h2>${year}</h2><p>Month by month</p></div>${years.length > 1 && html`<${Pick} label="Year" value=${String(year)} onChange=${(v) => setYear(Number(v))} options=${years.map((y) => ({ id: String(y), label: String(y) }))} />`}</header>
      <div class="table-scroll" tabindex="0" role="region" aria-label=${`Report for ${year}`}><table class="table">
        <thead><tr><th>Month</th>${cols.map(([k, label]) => html`<th key=${k} class="num">${label}</th>`)}</tr></thead>
        <tbody>${report.months.map((m) => html`<tr key=${m.label} class=${m.sales || m.orders ? '' : 'faint'}><td>${m.label}</td>${cols.map(([k]) => html`<td key=${k} class="num">${k === 'profit' && m[k] ? html`<${Profit} value=${m[k]} plain />` : money(m[k])}</td>`)}</tr>`)}</tbody>
        <tfoot><tr><td>Total</td>${cols.map(([k]) => html`<td key=${k} class="num">${money(report.total[k])}</td>`)}</tr></tfoot>
      </table></div>
    </section>
    <section class="card"><header><div><h2>Save as a spreadsheet</h2><p>Opens in Excel, Numbers or Google Sheets. Handy at tax time.</p></div></header>
      <div class="button-row">${files.map(([label, make]) => html`<${Button} key=${label} icon="download" onClick=${() => download(`packs-${year}-${label.toLowerCase().replace(/ /g, '-')}.csv`, make(), 'text/csv')}>${label}<//>`)}</div>
    </section>`;
}

function History({ app }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(60);
  const events = useMemo(() => {
    const out = [];
    for (const o of app.orders) {
      out.push({ id: o.id, date: o.date, at: o.createdAt, icon: 'orders', path: `/orders/${o.id}`, title: titleOf(o.items, app.state), what: 'Order', sub: [plural(app.derived.orders[o.id].units, 'item'), o.supplier].filter(Boolean).join(', '), amount: -app.derived.orders[o.id].total });
      if (o.arrived && o.arrivedOn && o.arrivedOn !== o.date) out.push({ id: `${o.id}-in`, date: o.arrivedOn, at: o.createdAt + 1, icon: 'truck', path: `/orders/${o.id}`, title: titleOf(o.items, app.state), what: 'Arrived', sub: o.supplier || '', amount: null });
    }
    for (const s of app.sales) out.push({ id: s.id, date: s.date, at: s.createdAt, icon: 'sales', path: `/sales/${s.id}`, title: titleOf(s.items, app.state), what: 'Sale', sub: channelName(app.state, s.channelId), amount: app.derived.sales[s.id].revenue, profit: app.derived.sales[s.id].profit });
    for (const m of app.moves) {
      const product = productOf(app.state, m.productId);
      out.push({ id: m.id, date: m.date, at: m.createdAt, icon: 'move', path: `/stock/${m.productId}`, title: product.name, what: m.to === KEPT ? 'Kept' : m.to === LOST ? 'Lost' : 'Moved', sub: `${countOf(m, product)}, ${placeName(m.from, app.state.channels)} to ${placeName(m.to, app.state.channels)}`, amount: null });
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0)));
  }, [app.version]);
  const q = normalize(query);
  const shown = events.filter((e) => !q || q.split(' ').every((w) => normalize(`${e.title} ${e.what} ${e.sub}`).includes(w)));
  const byDay = [];
  for (const e of shown.slice(0, limit)) {
    if (byDay[byDay.length - 1]?.date !== e.date) byDay.push({ date: e.date, list: [] });
    byDay[byDay.length - 1].list.push(e);
  }
  const save = () => download('packs-history.csv', toCSV(['Date', 'What', 'Product', 'Details', 'Amount', 'Profit'], shown.map((e) => [e.date, e.what, e.title, e.sub, e.amount, e.profit ?? null])), 'text/csv');
  return html`<div class="list-tools list-tools-row"><${SearchField} value=${query} onChange=${setQuery} placeholder="Search everything" /><${Button} icon="download" onClick=${save}>Spreadsheet<//></div>
    ${byDay.map(
      (d) => html`<section class="day" key=${d.date}><h2>${longDate(d.date)}</h2><div class="card list-card">
        ${d.list.map((e) => html`<a class="order-line" key=${e.id} href=${href(e.path)}><span class="round-icon"><${Icon} name=${e.icon} size=${17} /></span>
          <span class="list-main"><strong>${e.title}</strong><small>${e.what}${e.sub ? ` \u00b7 ${e.sub}` : ''}</small></span>
          ${e.amount !== null && html`<span class="list-end"><b>${money(e.amount)}</b>${e.what === 'Sale' && html`<small><${Profit} value=${e.profit} /></small>`}</span>`}</a>`)}
      </div></section>`,
    )}
    ${!shown.length && html`<p class="quiet center tall">Nothing matches.</p>`}
    ${shown.length > limit && html`<div class="button-row center"><${Button} onClick=${() => setLimit(limit + 120)}>Show more<//></div>`}`;
}

export function Data({ id }) {
  const app = useApp();
  const tab = TABS.some((t) => t.id === id) ? id : 'charts';
  const [range, setRange] = useState(app.settings.range && app.settings.range !== '30d' ? app.settings.range : '6m');
  const [productId, setProduct] = useState('');
  const [channelId, setChannel] = useState('');
  const all = useMemo(() => facts(app.state, app.derived), [app.version]);
  if (app.isEmpty) {
    return html`<div class="page"><${PageHead} title="Data" /><${Empty} icon="data" title="Charts start with your first sale">Profit by month, your best places to sell, how fast each product moves, and more. All of it fills in by itself.<//></div>`;
  }
  const first = [...all.sold, ...all.bought].reduce((min, r) => (r.date < min ? r.date : min), app.today);
  const dates = rangeDates(range, app.today, first);
  const filter = { productId: productId || undefined, channelId: channelId || undefined };
  const active = app.products.filter((p) => app.derived.products[p.id].boughtPacks || app.derived.products[p.id].soldPacks);
  return html`<div class="page page-data">
    <${PageHead} title="Data" />
    <${Segmented} class="tabs" label="Section" value=${tab} options=${TABS} onChange=${(t) => go(`/data/${t}`, { replace: true })} />
    ${(tab === 'charts' || tab === 'products') &&
    html`<div class="filters">
      <${Segmented} label="Time range" value=${range} options=${RANGES} onChange=${setRange} />
      ${tab === 'charts' && html`<${Pick} label="Product" value=${productId} onChange=${setProduct} options=${[{ id: '', label: 'All products' }, ...active.map((p) => ({ id: p.id, label: p.name }))]} />`}
      <${Pick} label="Place" value=${channelId} onChange=${setChannel} options=${[{ id: '', label: 'All places' }, ...app.channels.map((c) => ({ id: c.id, label: c.name }))]} />
    </div>`}
    ${tab === 'charts' && html`<${Charts} app=${app} all=${all} filter=${filter} range=${dates} />`}
    ${tab === 'products' && html`<${Products} app=${app} all=${all} filter=${{ channelId: filter.channelId }} range=${dates} />`}
    ${tab === 'reports' && html`<${Reports} app=${app} all=${all} />`}
    ${tab === 'history' && html`<${History} app=${app} />`}
  </div>`;
}

