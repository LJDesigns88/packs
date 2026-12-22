// Made-up orders and sales, so you can look around before adding your own.
// Never saved and never synced.

import { makeProduct } from './core/catalog.js';
import { addDays, weekday } from './core/format.js';
import { CHANNELS } from './core/defaults.js';
import { emptyState } from './core/merge.js';

/** Random numbers that come out the same every time. */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cents = (n) => Math.round(n * 100) / 100;

export function makeExample(today) {
  const state = emptyState();
  const roll = dice(151);
  const between = (a, b) => a + roll() * (b - a);
  const product = Object.fromEntries(
    [['m', '151 Booster Bundle'], ['a', 'Ascended Heroes Booster Bundle'], ['p', 'Prismatic Evolutions Booster Bundle'], ['e', 'Destined Rivals Elite Trainer Box']].map(([k, name]) => [k, makeProduct(name)]),
  );
  let clock = 1000;
  const put = (name, r) => (state[name][r.id] = { createdAt: ++clock, updatedAt: clock, ...r });
  Object.values(product).forEach((p) => put('products', p));
  Object.values(CHANNELS).forEach((c) => put('channels', { ...c }));

  // [days ago, supplier, items as [product, how many, price each], shipping, days to arrive]
  const orders = [
    [206, 'Northside Wholesale', [['m', 12, 61], ['p', 8, 44]], 18.5, 5],
    [171, 'Northside Wholesale', [['m', 14, 62.5]], 14, 4],
    [138, 'Cardinal Supply', [['p', 14, 42], ['e', 4, 52]], 21, 6],
    [109, 'Northside Wholesale', [['m', 16, 63], ['a', 12, 38]], 24, 5],
    [76, 'Northside Wholesale', [['m', 16, 63], ['p', 10, 43]], 22, 4],
    [47, 'Cardinal Supply', [['a', 18, 36.5]], 16, 5],
    [26, 'Northside Wholesale', [['m', 20, 64], ['a', 8, 38], ['p', 8, 43.5]], 27.5, 4],
    [4, 'Northside Wholesale', [['m', 20, 64], ['a', 12, 38]], 26, null],
  ];
  const home = { m: 0, a: 0, p: 0, e: 0 };
  const machine = { m: 0, a: 0, p: 0 };
  const arrivals = [];
  orders.forEach(([ago, supplier, items, shipping, wait], n) => {
    const date = addDays(today, -ago);
    const arrivedOn = wait === null ? '' : addDays(date, wait);
    put('orders', {
      id: `o-demo-${n}`, date, supplier, number: `${supplier === 'Cardinal Supply' ? 'CS' : 'NW'}-${20410 + n * 37}`,
      items: items.map(([k, qty, each], i) => ({ id: `i${i}`, productId: product[k].id, qty, total: cents(qty * each) })),
      shipping, tax: 0, discount: 0, other: 0, arrived: wait !== null, arrivedOn, eta: wait === null ? addDays(today, 2) : '', files: [], notes: '',
    });
    if (wait !== null) items.forEach(([k, qty]) => arrivals.push({ on: arrivedOn, k, packs: qty * product[k].packs }));
  });

  const prices = { m: [172, 189], a: [66, 76], p: [82, 95], e: [88, 99] };
  const packPrice = { m: 30, a: 12, p: 15 };
  const buyers = ['', '', '', 'Sam R.', 'Jules', 'T. Alvarez', ''];
  let sales = 0;
  const sell = (date, channelId, k, qty, unit, total, more = {}) => {
    const c = CHANNELS[channelId];
    put('sales', {
      id: `s-demo-${++sales}`, date, channelId, items: [{ id: 'i', productId: product[k].id, unit, qty, total: cents(total) }],
      fees: cents((total * c.feePct) / 100 + c.feeFixed), shipping: 0, shipCharged: 0, files: [], number: '', buyer: '', notes: '', ...more,
    });
  };

  for (let day = addDays(today, -205); day <= today; day = addDays(day, 1)) {
    for (const a of arrivals) if (a.on === day) home[a.k] += a.packs;
    const weekend = [0, 5, 6].includes(weekday(day));
    for (const k of ['m', 'p', 'a', 'e']) {
      const size = product[k].packs;
      const chance = { m: 0.31, p: 0.16, a: 0.17, e: 0.06 }[k] * (weekend ? 1.5 : 0.85);
      if (roll() > chance || home[k] < size) continue;
      const qty = roll() > 0.86 && home[k] >= size * 2 ? 2 : 1;
      const where = roll();
      const channel = where < 0.52 ? 'ebay' : where < 0.76 ? 'facebook' : where < 0.9 ? 'site' : 'person';
      const online = channel === 'ebay' || channel === 'site';
      const asked = Math.round(between(...prices[k]) * (channel === 'ebay' ? 1 : channel === 'site' ? 0.97 : 0.93));
      const price = online ? asked - 0.01 : Math.round(asked / 5) * 5;
      sell(day, channel, k, qty, 'item', price * qty, {
        shipping: online ? cents(between(5.2, 7.9)) : 0,
        number: channel === 'ebay' ? `${String(Math.floor(between(10, 28))).padStart(2, '0')}-${Math.floor(between(10000, 14999))}-${Math.floor(between(10000, 99999))}` : '',
        buyer: buyers[Math.floor(roll() * buyers.length)],
      });
      home[k] -= qty * size;
    }
    // Once a week the machine is counted and topped up.
    if (weekday(day) === 0 && day > addDays(today, -165)) {
      const sold = [];
      for (const k of ['m', 'a', 'p']) {
        const n = Math.min(machine[k], Math.floor(between(0, 5)));
        if (n > 0) sold.push([k, n]);
        machine[k] -= n;
      }
      if (sold.length) {
        put('sales', {
          id: `s-demo-${++sales}`, date: day, channelId: 'vending', source: 'count', fees: 0, shipping: 0, shipCharged: 0, files: [], number: '', buyer: '', notes: '',
          items: sold.map(([k, n], i) => ({ id: `i${i}`, productId: product[k].id, unit: 'pack', qty: n, total: n * packPrice[k] })),
        });
      }
      for (const k of ['m', 'a', 'p']) {
        const need = 12 - machine[k];
        if (need >= 6 && home[k] >= 12) {
          put('moves', { id: `m-demo-${day}-${k}`, date: day, productId: product[k].id, qty: 1, unit: 'item', from: 'home', to: 'vending' });
          home[k] -= 6;
          machine[k] += 6;
        }
      }
    }
  }
  put('restocks', { id: product.m.id, everyDays: 14, date: '', limit: 20, supplier: 'Northside Wholesale', note: '' });
  put('restocks', { id: product.p.id, everyDays: null, date: addDays(today, 3), limit: 10, supplier: 'Cardinal Supply', note: 'Opens at 9 AM' });
  put('restocks', { id: product.a.id, everyDays: null, date: today, limit: 12, supplier: 'Northside Wholesale', note: '' });
  return state;
}
