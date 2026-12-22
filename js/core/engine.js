// The money and stock math. Pure functions: records in, answers out.
//
// Stock is counted in packs, because a bundle can be sold sealed or as single packs.
// Costs are first in, first out: the oldest stock on hand is used up first.

import { addDays, daysBetween, sum, toISO, todayISO } from './format.js';

export const HOME = 'home';
export const KEPT = 'kept';
export const LOST = 'lost';
const EPS = 1e-6;

export const live = (collection) => Object.values(collection || {}).filter((r) => r && !r.deleted);

const byDate = (a, b) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0);

/** Adds up one order and works out what each item really cost with shipping, tax and discounts. */
export function orderMath(order) {
  const items = order.items || [];
  const subtotal = sum(items, (i) => i.total);
  const extras =
    (order.shipping || 0) + (order.tax || 0) + (order.other || 0) - (order.discount || 0);
  const units = sum(items, (i) => i.qty);
  const lines = items.map((item) => {
    const qty = item.qty || 0;
    const share = subtotal > 0 ? (item.total || 0) / subtotal : units > 0 ? qty / units : 0;
    const trueTotal = (item.total || 0) + extras * share;
    return {
      ...item,
      each: qty ? (item.total || 0) / qty : 0,
      trueTotal,
      trueEach: qty ? trueTotal / qty : 0,
    };
  });
  return { subtotal, extras, total: subtotal + extras, units, lines };
}

/**
 * Keeps "how many", "each" and "total" of one line in step while it is being typed.
 * The price you typed last stays as it is and the other one follows. fixed: 'each' or 'total'.
 */
export function reprice(line, patch) {
  const next = { ...line, ...patch };
  if ('total' in patch) next.fixed = 'total';
  if ('each' in patch) next.fixed = 'each';
  if (next.fixed === 'total') next.each = next.total !== null && next.qty ? next.total / next.qty : null;
  else next.total = next.each === null ? null : Math.round(next.each * (next.qty || 0) * 100) / 100;
  return next;
}

/** What a selling place usually keeps, e.g. eBay's percentage plus its per-order fee. */
export function estimateFee(channel, amount) {
  if (!channel || !(amount > 0)) return 0;
  const pct = Number(channel.feePct) || 0;
  const fixed = Number(channel.feeFixed) || 0;
  return Math.round((amount * pct + fixed * 100)) / 100;
}

export const packsOf = (product) => Math.max(1, Number(product?.packs) || 1);

function emptyProduct(id, product) {
  return {
    id,
    product,
    packs: packsOf(product),
    places: { [HOME]: 0 },
    onHand: 0,
    stockCost: 0,
    onTheWay: 0,
    onTheWayCost: 0,
    short: 0,
    boughtPacks: 0,
    spent: 0,
    soldPacks: 0,
    revenue: 0,
    cost: 0,
    fees: 0,
    shipping: 0,
    profit: 0,
    keptCost: 0,
    lostCost: 0,
    byChannel: {},
    sale: { item: null, pack: null },
    lots: [],
    lastOrder: null,
    lastSaleDate: null,
    firstArrival: null,
    daysToSell: null,
    perDay: 0,
    runsOutOn: null,
    trueEach: null,
  };
}

export function compute(state, today = todayISO()) {
  const productRecords = state.products || {};
  const products = {};
  const entry = (id) => (products[id] ||= emptyProduct(id, productRecords[id]));
  for (const p of live(productRecords)) entry(p.id);

  // 1. Everything bought becomes a "lot" with its own true cost.
  const orders = {};
  for (const order of live(state.orders)) {
    const math = orderMath(order);
    const info = { ...math, id: order.id, packs: 0, soldPacks: 0, revenue: 0, profit: 0, cost: 0 };
    orders[order.id] = info;
    info.lines.forEach((line) => {
      const p = entry(line.productId);
      const packs = (line.qty || 0) * p.packs;
      const lot = {
        orderId: order.id,
        itemId: line.id,
        line,
        orderDate: order.date,
        arrived: !!order.arrived,
        date: order.arrived ? order.arrivedOn || order.date : null,
        packs,
        left: packs,
        costPerPack: packs ? line.trueTotal / packs : 0,
        createdAt: order.createdAt || 0,
      };
      line.lot = lot;
      line.sold = 0;
      line.left = line.qty || 0;
      info.packs += packs;
      p.lots.push(lot);
      p.boughtPacks += packs;
      p.spent += line.trueTotal;
      if (order.arrived) {
        p.places[HOME] += packs;
        if (!p.firstArrival || lot.date < p.firstArrival) p.firstArrival = lot.date;
      } else {
        p.onTheWay += packs;
      }
      if (!p.lastOrder || order.date > p.lastOrder.date || (order.date === p.lastOrder.date && lot.createdAt > p.lastOrder.createdAt)) {
        p.lastOrder = {
          id: order.id,
          date: order.date,
          qty: line.qty || 0,
          trueEach: line.trueEach,
          supplier: order.supplier || '',
          createdAt: lot.createdAt,
        };
      }
    });
  }
  const FAR = '9999-12-31';
  for (const p of Object.values(products)) {
    p.lots.sort((a, b) => {
      const da = a.date || FAR;
      const db = b.date || FAR;
      if (da !== db) return da < db ? -1 : 1;
      if (a.orderDate !== b.orderDate) return a.orderDate < b.orderDate ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }

  // Takes packs from the oldest lots and reports what they cost.
  const consume = (p, packs) => {
    const parts = [];
    let need = packs;
    for (const lot of p.lots) {
      if (need <= EPS) break;
      if (lot.left <= EPS) continue;
      const take = Math.min(need, lot.left);
      lot.left -= take;
      need -= take;
      parts.push({ lot, orderId: lot.orderId, packs: take, cost: take * lot.costPerPack });
    }
    const missing = need > EPS ? need : 0;
    const known = p.lots.length ? p.lots[p.lots.length - 1].costPerPack : null;
    const cost = sum(parts, (x) => x.cost) + (missing && known !== null ? missing * known : 0);
    return { parts, missing, cost, costKnown: !missing || known !== null };
  };

  const takeFrom = (p, place, packs) => {
    const got = Math.min(Math.max(0, p.places[place] || 0), packs);
    if (got > 0) p.places[place] -= got;
    return packs - got;
  };

  // Uses the place it was sold from, then your own shelf, then wherever there is stock.
  const removeStock = (p, place, packs) => {
    let need = takeFrom(p, place, packs);
    if (need > EPS) need = takeFrom(p, HOME, need);
    if (need > EPS) {
      const others = Object.keys(p.places).sort((a, b) => p.places[b] - p.places[a]);
      for (const other of others) if (need > EPS) need = takeFrom(p, other, need);
    }
    if (need > EPS) p.places[HOME] -= need;
  };

  // 2. Replay moves and sales in the order they happened.
  const events = [
    ...live(state.moves).map((r) => ({ kind: 'move', record: r, date: r.date, createdAt: r.createdAt })),
    ...live(state.sales).map((r) => ({ kind: 'sale', record: r, date: r.date, createdAt: r.createdAt })),
  ].sort(byDate);

  const sales = {};
  const moves = {};
  const issues = [];
  const totals = { spent: 0, revenue: 0, fees: 0, shipping: 0, cost: 0, profit: 0, lost: 0, kept: 0 };
  totals.spent = sum(Object.values(orders), (o) => o.total);

  for (const { kind, record } of events) {
    if (kind === 'move') {
      const p = entry(record.productId);
      const packs = (record.qty || 0) * (record.unit === 'pack' ? 1 : p.packs);
      if (record.to === KEPT || record.to === LOST) {
        removeStock(p, record.from || HOME, packs);
        const used = consume(p, packs);
        moves[record.id] = { cost: used.cost, packs };
        if (record.to === LOST) {
          p.lostCost += used.cost;
          p.profit -= used.cost;
          totals.lost += used.cost;
          totals.profit -= used.cost;
        } else {
          p.keptCost += used.cost;
          totals.kept += used.cost;
        }
        continue;
      }
      const from = record.from || HOME;
      const rest = takeFrom(p, from, packs);
      if (rest > EPS) p.places[HOME] = (p.places[HOME] || 0) - rest;
      p.places[record.to] = (p.places[record.to] || 0) + packs;
      moves[record.id] = { cost: 0, packs };
      continue;
    }

    const sale = record;
    const items = sale.items || [];
    const goods = sum(items, (i) => i.total);
    const units = sum(items, (i) => i.qty);
    const charged = sale.shipCharged || 0;
    const result = {
      id: sale.id,
      revenue: goods + charged,
      fees: sale.fees || 0,
      shipping: sale.shipping || 0,
      cost: 0,
      profit: 0,
      packs: 0,
      units,
      missingPacks: 0,
      costKnown: true,
      items: [],
    };
    for (const item of items) {
      const p = entry(item.productId);
      const packs = (item.qty || 0) * (item.unit === 'pack' ? 1 : p.packs);
      const share = goods > 0 ? (item.total || 0) / goods : units > 0 ? (item.qty || 0) / units : 0;
      const revenue = (item.total || 0) + charged * share;
      const fees = result.fees * share;
      const shipping = result.shipping * share;
      removeStock(p, sale.channelId, packs);
      const used = consume(p, packs);
      const profit = used.costKnown ? revenue - fees - shipping - used.cost : null;

      result.items.push({
        ...item,
        packs,
        revenue,
        fees,
        shipping,
        cost: used.cost,
        profit,
        costKnown: used.costKnown,
        missingPacks: used.missing,
        each: item.qty ? (item.total || 0) / item.qty : 0,
        costEach: item.qty ? used.cost / item.qty : 0,
        parts: used.parts.map(({ orderId, packs: n, cost, lot }) => ({
          orderId,
          packs: n,
          cost,
          days: Math.max(0, daysBetween(lot.date || lot.orderDate, sale.date)),
        })),
      });
      result.packs += packs;
      result.cost += used.cost;
      result.missingPacks += used.missing;
      if (!used.costKnown) result.costKnown = false;
      if (used.missing) {
        issues.push({
          type: 'missing-stock',
          saleId: sale.id,
          productId: item.productId,
          packs: used.missing,
          known: used.costKnown,
        });
      }

      // Give each order credit for the part of the sale it supplied.
      for (const part of used.parts) {
        const portion = packs ? part.packs / packs : 0;
        const info = orders[part.orderId];
        const line = part.lot.line;
        info.soldPacks += part.packs;
        info.revenue += revenue * portion;
        info.cost += part.cost;
        info.profit += (revenue - fees - shipping) * portion - part.cost;
        line.sold += part.packs / p.packs;
      }

      p.soldPacks += packs;
      p.revenue += revenue;
      p.fees += fees;
      p.shipping += shipping;
      p.cost += used.cost;
      if (profit !== null) p.profit += profit;
      if (!p.lastSaleDate || sale.date >= p.lastSaleDate) p.lastSaleDate = sale.date;
      const unit = item.unit === 'pack' ? 'pack' : 'item';
      const seen = (p.sale[unit] ||= { qty: 0, total: 0, last: 0, lastDate: '', profit: 0, cost: 0, knownQty: 0, profitEach: null, costEach: null });
      seen.qty += item.qty || 0;
      seen.total += item.total || 0;
      if (profit !== null && item.qty) {
        seen.profit += profit;
        seen.cost += used.cost;
        seen.knownQty += item.qty;
        seen.profitEach = seen.profit / seen.knownQty;
        seen.costEach = seen.cost / seen.knownQty;
      }
      if (sale.date >= seen.lastDate && item.qty) {
        seen.last = (item.total || 0) / item.qty;
        seen.lastDate = sale.date;
      }
      const ch = (p.byChannel[sale.channelId] ||= {
        packs: 0,
        qty: { item: 0, pack: 0 },
        total: { item: 0, pack: 0 },
        last: { item: null, pack: null },
        revenue: 0,
        profit: 0,
        profitPacks: 0,
        profitPerItem: null,
      });
      ch.packs += packs;
      ch.qty[unit] += item.qty || 0;
      ch.total[unit] += item.total || 0;
      if (item.qty) ch.last[unit] = (item.total || 0) / item.qty;
      ch.revenue += revenue;
      if (profit !== null) {
        ch.profit += profit;
        ch.profitPacks += packs;
      }
    }
    result.profit = result.costKnown
      ? result.revenue - result.fees - result.shipping - result.cost
      : null;
    result.margin = result.profit !== null && result.revenue > 0 ? result.profit / result.revenue : null;
    result.roi = result.profit !== null && result.cost > 0 ? result.profit / result.cost : null;
    sales[sale.id] = result;
    totals.revenue += result.revenue;
    totals.fees += result.fees;
    totals.shipping += result.shipping;
    totals.cost += result.cost;
    if (result.profit !== null) totals.profit += result.profit;
  }

  // 3. Settle the shelves and work out averages and pace.
  const PACE_DAYS = 30;
  const recent = {};
  const speed = {};
  for (const sale of live(state.sales)) {
    const age = daysBetween(sale.date, today);
    for (const item of sales[sale.id].items) {
      if (age >= 0 && age < PACE_DAYS) recent[item.productId] = (recent[item.productId] || 0) + item.packs;
      for (const part of item.parts) {
        const s = (speed[item.productId] ||= { days: 0, packs: 0 });
        s.days += part.days * part.packs;
        s.packs += part.packs;
      }
    }
  }

  for (const p of Object.values(products)) {
    // Sold or moved before it was marked as arrived: it must have come from the delivery.
    if (p.places[HOME] < -EPS && p.onTheWay > 0) {
      const early = Math.min(-p.places[HOME], p.onTheWay);
      p.places[HOME] += early;
      p.onTheWay -= early;
    }
    if (p.places[HOME] < -EPS) {
      p.short = Math.round(-p.places[HOME]);
      p.places[HOME] = 0;
    }
    for (const place of Object.keys(p.places)) p.places[place] = Math.round(p.places[place] * 1e4) / 1e4;
    p.onHand = sum(Object.values(p.places));

    for (const lot of p.lots) {
      if (lot.arrived) p.stockCost += lot.left * lot.costPerPack;
      else p.onTheWayCost += lot.left * lot.costPerPack;
      lot.line.left = lot.left / p.packs;
    }
    const waiting = p.lots.filter((l) => l.left > EPS);
    const leftPacks = sum(waiting, (l) => l.left);
    if (leftPacks > 0) p.trueEach = (sum(waiting, (l) => l.left * l.costPerPack) / leftPacks) * p.packs;
    else if (p.lots.length) p.trueEach = p.lots[p.lots.length - 1].costPerPack * p.packs;

    for (const ch of Object.values(p.byChannel)) {
      if (ch.profitPacks > 0) ch.profitPerItem = (ch.profit / ch.profitPacks) * p.packs;
    }
    if (speed[p.id]?.packs) p.daysToSell = speed[p.id].days / speed[p.id].packs;

    const sinceArrival = p.firstArrival ? daysBetween(p.firstArrival, today) + 1 : PACE_DAYS;
    const window = Math.min(PACE_DAYS, Math.max(7, sinceArrival));
    p.perDay = (recent[p.id] || 0) / window;
    const lasts = p.perDay > 0 ? Math.floor(p.onHand / p.perDay + EPS) : Infinity;
    if (lasts <= 365) p.runsOutOn = addDays(today, lasts); // further away is only a guess
  }
  for (const info of Object.values(orders)) for (const line of info.lines) delete line.lot;

  return { today, products, orders, sales, moves, issues, totals };
}

/** The date you can order a product again, or null when it isn't known. */
export function nextOrderDate(restock, stats) {
  if (!restock || restock.deleted) return null;
  const last = stats?.lastOrder;
  const gap = Number(restock.everyDays) || 0;
  // When it repeats, an order placed after the date was set uses that date up, even a few days early.
  const early = gap > 0 && last && last.createdAt > restock.updatedAt && last.date >= toISO(new Date(restock.updatedAt));
  if (restock.date && !early && (!last || restock.date > last.date)) return restock.date;
  return gap > 0 && last ? addDays(last.date, gap) : null;
}
