// Everything the Data section shows, worked out from the same facts so numbers always agree.

import { live, LOST } from './engine.js';
import { addDays, addMonths, daysBetween, monthName, monthShort, shortDate, sum, weekday } from './format.js';

export const RANGES = [
  { id: '30d', label: '30D', name: 'Last 30 days' },
  { id: '90d', label: '90D', name: 'Last 90 days' },
  { id: '6m', label: '6M', name: 'Last 6 months' },
  { id: '1y', label: '1Y', name: 'Last 12 months' },
  { id: 'all', label: 'All', name: 'All time' },
];

/** One flat row per item sold, item bought and item lost. */
export function facts(state, derived) {
  const sold = [];
  const bought = [];
  const lost = [];
  for (const sale of live(state.sales)) {
    for (const item of derived.sales[sale.id].items) {
      sold.push({ ...item, saleId: sale.id, date: sale.date, channelId: sale.channelId });
    }
  }
  for (const order of live(state.orders)) {
    const info = derived.orders[order.id];
    for (const line of info.lines) {
      bought.push({
        orderId: order.id,
        date: order.date,
        supplier: order.supplier || '',
        productId: line.productId,
        qty: line.qty || 0,
        spent: line.trueTotal,
        trueEach: line.trueEach,
      });
    }
    if (!info.lines.length) bought.push({ orderId: order.id, date: order.date, supplier: order.supplier || '', qty: 0, spent: info.total });
  }
  for (const move of live(state.moves)) {
    if (move.to === LOST) lost.push({ date: move.date, productId: move.productId, cost: derived.moves[move.id]?.cost || 0 });
  }
  return { sold, bought, lost };
}

export function pick(all, { from, to, productId, channelId } = {}) {
  const inRange = (r) => (!from || r.date >= from) && (!to || r.date <= to) && (!productId || r.productId === productId);
  return {
    sold: all.sold.filter((r) => inRange(r) && (!channelId || r.channelId === channelId)),
    bought: channelId ? [] : all.bought.filter(inRange),
    lost: channelId ? [] : all.lost.filter(inRange),
  };
}

export function totals({ sold, bought, lost }) {
  const revenue = sum(sold, (r) => r.revenue);
  const fees = sum(sold, (r) => r.fees);
  const shipping = sum(sold, (r) => r.shipping);
  const cost = sum(sold, (r) => r.cost);
  const lostCost = sum(lost, (r) => r.cost);
  const known = sold.filter((r) => r.profit !== null);
  const open = sold.filter((r) => r.profit === null); // sold before the order behind it was added
  const profit = sum(known, (r) => r.profit) - lostCost;
  const knownRevenue = sum(known, (r) => r.revenue);
  const parts = sold.flatMap((r) => r.parts || []);
  const partPacks = sum(parts, (p) => p.packs);
  const items = sum(sold, (r) => (r.unit === 'pack' ? 0 : r.qty));
  return {
    revenue,
    fees,
    shipping,
    cost,
    lost: lostCost,
    profit,
    unknown: sum(open, (r) => r.revenue - r.fees - r.shipping),
    unknownSales: new Set(open.map((r) => r.saleId)).size,
    spent: sum(bought, (r) => r.spent),
    items,
    packs: sum(sold, (r) => (r.unit === 'pack' ? r.qty : 0)),
    boughtItems: sum(bought, (r) => r.qty),
    sales: new Set(sold.map((r) => r.saleId)).size,
    orders: new Set(bought.map((r) => r.orderId)).size,
    margin: knownRevenue > 0 ? profit / knownRevenue : null,
    roi: cost > 0 ? profit / cost : null,
    daysToSell: partPacks ? sum(parts, (p) => p.days * p.packs) / partPacks : null,
  };
}

export function rangeDates(id, today, first) {
  const monthStart = `${today.slice(0, 7)}-01`;
  if (id === '30d') return { from: addDays(today, -29), to: today };
  if (id === '90d') return { from: addDays(today, -90), to: today };
  if (id === '6m') return { from: addMonths(monthStart, -5), to: today };
  if (id === '1y') return { from: addMonths(monthStart, -11), to: today };
  return { from: first && first < today ? first : addDays(today, -29), to: today };
}

/** Splits a range into days, weeks or months, whichever reads best. */
export function buckets(from, to) {
  const days = daysBetween(from, to) + 1;
  const out = [];
  if (days <= 31) {
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ start: d, end: d, label: shortDate(d, d), long: shortDate(d, d) });
    return out;
  }
  if (days <= 120) {
    let end = to;
    while (end >= from) {
      const start = addDays(end, -6) < from ? from : addDays(end, -6);
      out.unshift({ start, end, label: shortDate(start, start), long: `${shortDate(start, start)} \u2013 ${shortDate(end, end)}` });
      end = addDays(end, -7);
    }
    return out;
  }
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = addMonths(m, 1)) {
    out.push({ start: m, end: addDays(addMonths(m, 1), -1), label: monthShort(m), long: monthName(m) });
  }
  return out;
}

export const series = (all, list) => list.map((b) => ({ ...b, ...totals(pick(all, { from: b.start, to: b.end })) }));

/** Running profit per day, for the line at the top of Overview. */
export function timeline(all, from, to) {
  const daily = new Map();
  const add = (date, n) => date >= from && date <= to && daily.set(date, (daily.get(date) || 0) + n);
  for (const r of all.sold) if (r.profit !== null) add(r.date, r.profit);
  for (const r of all.lost) add(r.date, -r.cost);
  let value = 0;
  const out = [];
  for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) {
    value += daily.get(d) || 0;
    out.push({ date: d, value, change: daily.get(d) || 0 });
  }
  return out;
}

/** What was paid for stock you still held at the end of each period. */
export function stockValue(all, moves, list) {
  return list.map((b) => {
    const until = (rows) => rows.filter((r) => r.date <= b.end);
    const value = sum(until(all.bought), (r) => r.spent) - sum(until(all.sold), (r) => r.cost) - sum(until(moves), (r) => r.cost);
    return { ...b, value: Math.max(0, value) };
  });
}

export function groupBy(all, key) {
  const keys = new Set([...all.sold.map((r) => r[key]), ...all.bought.map((r) => r[key])].filter(Boolean));
  return [...keys]
    .map((k) => ({
      key: k,
      ...totals({
        sold: all.sold.filter((r) => r[key] === k),
        bought: all.bought.filter((r) => r[key] === k),
        lost: all.lost.filter((r) => r[key] === k),
      }),
    }))
    .sort((a, b) => b.profit - a.profit || b.revenue - a.revenue);
}

/** What the stock from each supplier has made. `all` knows every order, even ones outside the time range. */
export function bySupplier(scoped, all = scoped) {
  const nameOf = new Map(all.bought.map((b) => [b.orderId, b.supplier || 'No name']));
  const out = new Map();
  const entry = (key) => {
    if (!out.has(key)) out.set(key, { key, spent: 0, items: 0, profit: 0 });
    return out.get(key);
  };
  for (const b of scoped.bought) {
    const e = entry(nameOf.get(b.orderId));
    e.spent += b.spent;
    e.items += b.qty;
  }
  for (const s of scoped.sold) {
    if (s.profit === null || !s.packs) continue;
    for (const part of s.parts) entry(nameOf.get(part.orderId)).profit += ((s.revenue - s.fees - s.shipping) * part.packs) / s.packs - part.cost;
  }
  return [...out.values()].sort((a, b) => b.profit - a.profit || b.spent - a.spent);
}

/** What one bundle or box makes sold sealed, next to opening it and selling the packs. */
export function wholeOrPacks(scoped, sizeOf) {
  const found = new Map();
  for (const s of scoped.sold) {
    if (s.profit === null || !s.packs || sizeOf(s.productId) < 2) continue;
    if (!found.has(s.productId)) found.set(s.productId, { item: [0, 0], pack: [0, 0] });
    const side = found.get(s.productId)[s.unit === 'pack' ? 'pack' : 'item'];
    side[0] += s.profit;
    side[1] += s.packs;
  }
  return [...found]
    .filter(([, { item, pack }]) => item[1] && pack[1])
    .map(([key, { item, pack }]) => ({ key, whole: (item[0] / item[1]) * sizeOf(key), packs: (pack[0] / pack[1]) * sizeOf(key) }))
    .sort((a, b) => Math.max(b.whole, b.packs) - Math.max(a.whole, a.packs));
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function byWeekday(all) {
  return [1, 2, 3, 4, 5, 6, 0].map((n) => ({
    label: DAY_NAMES[n],
    ...totals({ sold: all.sold.filter((r) => weekday(r.date) === n), bought: [], lost: [] }),
  }));
}

/** Month by month, from the month you started up to this one. */
export function monthlyReport(all, year, today = `${year}-12-31`) {
  const first = [...all.sold, ...all.bought, ...all.lost].reduce((min, r) => (r.date < min ? r.date : min), '9999');
  const months = Array.from({ length: 12 }, (_, i) => {
    const start = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    const end = addDays(addMonths(start, 1), -1);
    return { start, end, label: monthName(start).split(' ')[0], ...totals(pick(all, { from: start, to: end })) };
  }).filter((m) => (m.end >= first && m.start <= today) || m.sales || m.orders);
  return { year, months, total: totals(pick(all, { from: `${year}-01-01`, to: `${year}-12-31` })) };
}

export function yearsIn(all, today) {
  const years = new Set([Number(today.slice(0, 4))]);
  for (const r of [...all.sold, ...all.bought]) years.add(Number(r.date.slice(0, 4)));
  return [...years].sort((a, b) => b - a);
}
