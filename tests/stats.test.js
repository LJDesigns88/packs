import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { compute } from '../js/core/engine.js';
import { facts, pick, totals, buckets, series, groupBy, bySupplier, wholeOrPacks, rangeDates, monthlyReport, timeline } from '../js/core/stats.js';
import { BUNDLE_151, BUNDLE_PE, world, order, sale, move, near, reset } from './helpers.js';

beforeEach(reset);
const TODAY = '2026-12-22';
const sample = () => {
  const state = world({
    orders: [
      order('o1', '2026-10-05', [[BUNDLE_151, 10, 480]], { shipping: 20 }),
      order('o2', '2026-12-01', [[BUNDLE_PE, 4, 160]]),
    ],
    sales: [
      sale('s1', '2026-10-20', 'ebay', [[BUNDLE_151, 1, 150]], { fees: 20, shipping: 5 }),
      sale('s2', '2026-12-05', 'facebook', [[BUNDLE_151, 2, 300]]),
      sale('s3', '2026-12-06', 'vending', [[BUNDLE_PE, 6, 60, 'pack']]),
    ],
  });
  return { state, d: compute(state, TODAY) };
};

test('totals add up across orders and sales', () => {
  const { state, d } = sample();
  const t = totals(facts(state, d));
  assert.equal(t.spent, 660);
  assert.equal(t.revenue, 510);
  assert.ok(near(t.cost, 150 + 40));
  assert.ok(near(t.profit, 510 - 25 - 190));
  assert.equal(t.items, 3);
  assert.equal(t.packs, 6);
  assert.equal(t.sales, 3);
  assert.equal(t.orders, 2);
  assert.ok(near(t.margin, t.profit / 510, 4));
});

test('filters by date, product and place', () => {
  const { state, d } = sample();
  const all = facts(state, d);
  assert.equal(totals(pick(all, { from: '2026-12-01', to: TODAY })).revenue, 360);
  assert.equal(totals(pick(all, { productId: BUNDLE_PE.id })).spent, 160);
  const place = totals(pick(all, { channelId: 'ebay' }));
  assert.equal(place.revenue, 150);
  assert.equal(place.spent, 0); // orders don't belong to a selling place
});

test('month columns cover the whole range, including quiet months', () => {
  const { from, to } = rangeDates('6m', TODAY, '2026-10-05');
  assert.equal(from, '2026-07-01');
  const b = buckets(from, to);
  assert.deepEqual(b.map((x) => x.label), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  const { state, d } = sample();
  const s = series(facts(state, d), b);
  assert.equal(s[3].revenue, 150);
  assert.equal(s[4].revenue, 0);
  assert.equal(s[5].spent, 160);
});

test('short ranges use days and weeks', () => {
  const m = rangeDates('30d', TODAY);
  assert.equal(buckets(m.from, m.to).length, 30);
  const q = rangeDates('90d', TODAY);
  const weeks = buckets(q.from, q.to);
  assert.equal(weeks.length, 13);
  assert.equal(weeks.at(-1).end, TODAY);
});

test('running profit goes up day by day', () => {
  const { state, d } = sample();
  const t = timeline(facts(state, d), '2026-10-01', TODAY);
  assert.equal(t[0].value, 0);
  assert.ok(near(t.at(-1).value, d.totals.profit));
  assert.equal(t.at(-1).date, TODAY);
});

test('groups by product and by place, best first', () => {
  const { state, d } = sample();
  const f = facts(state, d);
  const places = groupBy(f, 'channelId');
  assert.equal(places[0].key, 'facebook');
  assert.ok(near(places[0].profit, 200));
  const products = groupBy(f, 'productId');
  assert.equal(products[0].key, BUNDLE_151.id);
});

test('lost stock counts against profit in the month it was lost', () => {
  const state = world({
    orders: [order('o1', '2026-12-01', [[BUNDLE_151, 2, 100]])],
    moves: [move('m1', '2026-12-03', BUNDLE_151, 1, 'item', 'home', 'lost')],
  });
  const d = compute(state, TODAY);
  assert.ok(near(totals(facts(state, d)).profit, -50));
});

test('a sale without a known cost is left out of profit, and does not pull down what you keep', () => {
  const state = world({
    orders: [order('o1', '2026-12-01', [[BUNDLE_151, 3, 150]])],
    sales: [
      sale('s1', '2026-12-05', 'facebook', [[BUNDLE_151, 1, 150]]),
      sale('s2', '2026-12-06', 'ebay', [[BUNDLE_PE, 1, 90]], { fees: 12, shipping: 5 }), // its order isn't in yet
    ],
    moves: [move('m1', '2026-12-07', BUNDLE_151, 1, 'item', 'home', 'lost')],
  });
  const all = facts(state, compute(state, TODAY));
  const t = totals(all);
  assert.deepEqual([t.revenue, t.profit, t.lost, t.unknown, t.unknownSales], [240, 50, 50, 73, 1]);
  assert.ok(near(t.margin, 50 / 150, 4));
  // The parts always add up to the sales money.
  assert.ok(near(t.cost + t.fees + t.shipping + t.lost + t.unknown + t.profit, t.revenue));
  const ebay = groupBy(all, 'channelId').find((p) => p.key === 'ebay');
  assert.deepEqual([ebay.margin, ebay.unknownSales], [null, 1]);
});

test('the monthly report adds up', () => {
  const { state, d } = sample();
  const r = monthlyReport(facts(state, d), 2026);
  assert.deepEqual([r.months[0].label, r.months[0].revenue], ['October', 150]);
  assert.equal(r.total.spent, 660);
});

test('profit follows the packs back to the supplier they came from', () => {
  const state = world({
    orders: [
      order('o1', '2026-11-01', [[BUNDLE_151, 1, 60]], { supplier: 'North' }),
      order('o2', '2026-11-10', [[BUNDLE_151, 2, 100]], { supplier: 'South' }),
    ],
    sales: [sale('s1', '2026-12-01', 'facebook', [[BUNDLE_151, 2, 300]])],
  });
  const all = facts(state, compute(state, '2026-12-22'));
  const [first, second] = bySupplier(all);
  // One bundle from each: 150 in, minus 50 from South and 60 from North.
  assert.deepEqual([first.key, Math.round(first.profit), first.spent, first.items], ['South', 100, 100, 2]);
  assert.deepEqual([second.key, Math.round(second.profit), second.spent, second.items], ['North', 90, 60, 1]);
});

test('a report leaves out the months before you started and the ones still to come', () => {
  const state = world({
    orders: [order('o1', '2026-10-02', [[BUNDLE_151, 1, 60]])],
    sales: [sale('s1', '2026-11-05', 'facebook', [[BUNDLE_151, 1, 150]])],
  });
  const all = facts(state, compute(state, '2026-12-22'));
  assert.deepEqual(monthlyReport(all, 2026, '2026-12-22').months.map((m) => m.label), ['October', 'November', 'December']);
  assert.deepEqual(monthlyReport(all, 2027, '2027-02-03').months.map((m) => m.label), ['January', 'February']);
});

test('selling whole can be compared with opening up and selling the packs', () => {
  const state = world({
    orders: [order('o1', '2026-11-01', [[BUNDLE_151, 10, 600], [BUNDLE_PE, 2, 80]])],
    sales: [
      sale('s1', '2026-12-01', 'ebay', [[BUNDLE_151, 2, 340]], { fees: 40 }),
      sale('s2', '2026-12-02', 'vending', [[BUNDLE_151, 3, 90, 'pack']]),
      sale('s3', '2026-12-03', 'facebook', [[BUNDLE_PE, 1, 90]]),
    ],
  });
  const rows = wholeOrPacks(facts(state, compute(state, '2026-12-22')), (id) => state.products[id].packs);
  // Whole: (340 - 40 - 120) / 2 = 90. Packs: 90 for half a bundle, so 180 - 60 = 120 for a whole one.
  // Prismatic Evolutions was only sold whole, so there is nothing to compare yet.
  assert.deepEqual(rows.map((r) => [r.key, Math.round(r.whole), Math.round(r.packs)]), [[BUNDLE_151.id, 90, 120]]);
});
