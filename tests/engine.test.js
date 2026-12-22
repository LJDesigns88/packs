import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { compute, orderMath, estimateFee, nextOrderDate, reprice } from '../js/core/engine.js';
import { BUNDLE_151, BUNDLE_PE, CHANNELS, world, order, sale, move, near, reset } from './helpers.js';

beforeEach(reset);
const TODAY = '2026-12-22';

test('the true cost of each item includes its share of shipping, tax and discounts', () => {
  const o = order('o1', '2026-12-01', [[BUNDLE_151, 10, 400], [BUNDLE_PE, 5, 100]], {
    shipping: 25,
    tax: 30,
    discount: 5,
  });
  const m = orderMath(o);
  assert.equal(m.subtotal, 500);
  assert.equal(m.total, 550);
  // 50 extra spread by value: 40 to the 151s, 10 to the Prismatics
  assert.ok(near(m.lines[0].trueEach, 44));
  assert.ok(near(m.lines[1].trueEach, 22));
});

test('an order with free items still adds up', () => {
  const m = orderMath(order('o1', '2026-12-01', [[BUNDLE_151, 2, 0]], { shipping: 10 }));
  assert.ok(near(m.lines[0].trueEach, 5));
});

test('profit is the sale price minus what was really paid, fees and shipping', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 10, 480]], { shipping: 20 })],
      sales: [sale('s1', '2026-12-10', 'ebay', [[BUNDLE_151, 1, 170]], { fees: 22.93, shipping: 5.2 })],
    }),
    TODAY,
  );
  const s = d.sales.s1;
  assert.ok(near(s.cost, 50));
  assert.ok(near(s.profit, 170 - 22.93 - 5.2 - 50));
  assert.equal(s.missingPacks, 0);
});

test('oldest stock is used up first, so each sale gets the right cost', () => {
  const d = compute(
    world({
      orders: [
        order('o1', '2026-11-01', [[BUNDLE_151, 2, 80]]),
        order('o2', '2026-12-01', [[BUNDLE_151, 2, 120]]),
      ],
      sales: [sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 3, 450]])],
    }),
    TODAY,
  );
  assert.ok(near(d.sales.s1.cost, 40 + 40 + 60));
  assert.deepEqual(
    d.sales.s1.items[0].parts.map((p) => [p.orderId, p.packs]),
    [['o1', 12], ['o2', 6]],
  );
});

test('stock that has arrived is used before stock still on the way', () => {
  const d = compute(
    world({
      orders: [
        order('late', '2026-11-01', [[BUNDLE_151, 1, 40]], { arrived: false, arrivedOn: null }),
        order('here', '2026-11-05', [[BUNDLE_151, 1, 60]]),
      ],
      sales: [sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 1, 150]])],
    }),
    TODAY,
  );
  assert.ok(near(d.sales.s1.cost, 60));
});

test('selling single packs uses a sixth of a bundle each', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 2, 96]])],
      sales: [sale('s1', '2026-12-10', 'vending', [[BUNDLE_151, 6, 60, 'pack']])],
    }),
    TODAY,
  );
  assert.ok(near(d.sales.s1.cost, 48));
  assert.ok(near(d.sales.s1.profit, 12));
  assert.equal(d.products[BUNDLE_151.id].onHand, 6);
});

test('stock is tracked by place, and a sale takes from where it was sold first', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 10, 480]])],
      moves: [move('m1', '2026-12-02', BUNDLE_151, 12, 'pack', 'home', 'vending')],
      sales: [
        sale('s1', '2026-12-10', 'vending', [[BUNDLE_151, 5, 50, 'pack']]),
        sale('s2', '2026-12-11', 'ebay', [[BUNDLE_151, 1, 170]]),
      ],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.equal(p.places.vending, 7);
  assert.equal(p.places.home, 60 - 12 - 6);
  assert.equal(p.onHand, 49);
  assert.equal(p.short, 0);
});

test('selling from an empty shelf pulls from the machine rather than going negative', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 2, 96]])],
      moves: [move('m1', '2026-12-02', BUNDLE_151, 2, 'item', 'home', 'vending')],
      sales: [sale('s1', '2026-12-11', 'ebay', [[BUNDLE_151, 1, 170]])],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.equal(p.places.home, 0);
  assert.equal(p.places.vending, 6);
  assert.equal(p.onHand, 6);
});

test('orders on the way are counted apart from stock on hand', () => {
  const d = compute(
    world({
      orders: [
        order('o1', '2026-12-01', [[BUNDLE_151, 2, 96]]),
        order('o2', '2026-12-20', [[BUNDLE_151, 5, 250]], { arrived: false, arrivedOn: null }),
      ],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.equal(p.onHand, 12);
  assert.equal(p.onTheWay, 30);
  assert.ok(near(p.stockCost, 96));
  assert.ok(near(p.onTheWayCost, 250));
});

test('selling more than was ordered is flagged and uses the last known cost', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 1, 50]])],
      sales: [sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 2, 300]])],
    }),
    TODAY,
  );
  assert.equal(d.sales.s1.missingPacks, 6);
  assert.ok(near(d.sales.s1.cost, 100));
  assert.equal(d.products[BUNDLE_151.id].short, 6);
  assert.equal(d.issues.length, 1);
  assert.equal(d.issues[0].saleId, 's1');
  assert.equal(d.issues[0].known, true);
});

test('a sale with no order at all has no made-up profit', () => {
  const d = compute(world({ sales: [sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 1, 150]])] }), TODAY);
  assert.equal(d.sales.s1.costKnown, false);
  assert.equal(d.sales.s1.profit, null);
  assert.equal(d.totals.profit, 0);
  assert.equal(d.totals.revenue, 150);
  assert.equal(d.issues[0].known, false);
});

test('fees and shipping are shared across items by price', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 1, 50], [BUNDLE_PE, 1, 40]])],
      sales: [sale('s1', '2026-12-10', 'ebay', [[BUNDLE_151, 1, 150], [BUNDLE_PE, 1, 50]], { fees: 20, shipping: 8 })],
    }),
    TODAY,
  );
  const [a, b] = d.sales.s1.items;
  assert.ok(near(a.profit, 150 - 15 - 6 - 50));
  assert.ok(near(b.profit, 50 - 5 - 2 - 40));
  assert.ok(near(d.sales.s1.profit, a.profit + b.profit));
});

test('shipping the buyer paid counts as money in', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 1, 50]])],
      sales: [sale('s1', '2026-12-10', 'ebay', [[BUNDLE_151, 1, 150]], { shipCharged: 6, shipping: 6 })],
    }),
    TODAY,
  );
  assert.ok(near(d.sales.s1.revenue, 156));
  assert.ok(near(d.sales.s1.profit, 100));
});

test('packs kept for yourself leave stock without hurting profit; lost ones count as a loss', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 3, 150]])],
      moves: [
        move('m1', '2026-12-03', BUNDLE_151, 1, 'item', 'home', 'kept'),
        move('m2', '2026-12-04', BUNDLE_151, 1, 'item', 'home', 'lost'),
      ],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.equal(p.onHand, 6);
  assert.ok(near(p.keptCost, 50));
  assert.ok(near(p.lostCost, 50));
  assert.ok(near(d.totals.profit, -50));
});

test('each order knows how much of it has sold and what it has made', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 10, 500]])],
      sales: [
        sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 4, 600]]),
        sale('s2', '2026-12-12', 'vending', [[BUNDLE_151, 6, 66, 'pack']]),
      ],
    }),
    TODAY,
  );
  const o = d.orders.o1;
  assert.equal(o.packs, 60);
  assert.equal(o.soldPacks, 30);
  assert.ok(near(o.revenue, 666));
  assert.ok(near(o.profit, 666 - 250));
  assert.ok(near(o.lines[0].left, 5));
});

test('deleted records are ignored', () => {
  const o = order('o1', '2026-12-01', [[BUNDLE_151, 1, 50]]);
  const d = compute(world({ orders: [{ ...o, deleted: true }] }), TODAY);
  assert.equal(d.totals.spent, 0);
  assert.equal(d.products[BUNDLE_151.id].onHand, 0);
});

test('how fast something sells and when it runs out', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-11-20', [[BUNDLE_151, 10, 500]])],
      sales: [
        sale('s1', '2026-12-05', 'facebook', [[BUNDLE_151, 3, 450]]),
        sale('s2', '2026-12-15', 'facebook', [[BUNDLE_151, 3, 450]]),
      ],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.ok(near(p.perDay, 36 / 30, 3)); // 36 packs over the last 30 days
  assert.equal(p.runsOutOn, '2027-01-11'); // 24 packs left / 1.2 a day = 20 days
  assert.ok(near(p.daysToSell, (15 * 18 + 25 * 18) / 36));
});

test('a run-out date more than a year away is left out', () => {
  const orders = [order('o1', '2026-11-01', [[BUNDLE_151, 500, 25000]])];
  const slow = compute(world({ orders, sales: [sale('s1', '2026-12-20', 'ebay', [[BUNDLE_151, 1, 150]])] }), TODAY);
  assert.equal(slow.products[BUNDLE_151.id].runsOutOn, null);
});

test('estimated selling fees come from the place you sold', () => {
  assert.ok(near(estimateFee(CHANNELS.ebay, 170), 22.93));
  assert.equal(estimateFee(CHANNELS.facebook, 170), 0);
  assert.equal(estimateFee(CHANNELS.ebay, 0), 0);
  assert.equal(estimateFee(undefined, 100), 0);
});

test('the next order date follows the date you set, then your usual gap', () => {
  const orders = [order('o1', '2026-12-10', [[BUNDLE_151, 10, 500]])];
  const id = BUNDLE_151.id;
  const at = (restock) => nextOrderDate(restock, compute(world({ orders }), TODAY).products[id]);
  assert.equal(at({ id, date: '2026-12-28' }), '2026-12-28');
  assert.equal(at({ id, everyDays: 14 }), '2026-12-24');
  // a date from before the last order is used up, so the gap takes over
  assert.equal(at({ id, date: '2026-12-01', everyDays: 7 }), '2026-12-17');
  assert.equal(at({ id, date: '2026-12-01' }), null);
  assert.equal(at(undefined), null);
});

test('ordering a bit early moves a repeating date on, and leaves a one-time date alone', () => {
  const id = BUNDLE_151.id;
  const at = (day) => new Date(2026, 11, day, 12).getTime();
  const early = { ...order('o1', '2026-12-22', [[BUNDLE_151, 20, 960]]), createdAt: at(22) };
  const next = (restock, o = early) => nextOrderDate({ id, date: '2026-12-24', updatedAt: at(20), ...restock }, compute(world({ orders: [o] }), TODAY).products[id]);
  assert.equal(next({ everyDays: 14 }), '2027-01-05');
  assert.equal(next({}), '2026-12-24'); // a date the supplier gave still stands
  // An older order typed in later doesn't use the date up.
  assert.equal(next({ everyDays: 14 }, { ...early, date: '2026-12-10' }), '2026-12-24');
  // Neither does an order from before you set the date.
  assert.equal(next({ everyDays: 14, updatedAt: at(23) }), '2026-12-24');
});

test('profit per bundle can be compared between places, packs included', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 10, 500]])],
      sales: [
        sale('s1', '2026-12-10', 'facebook', [[BUNDLE_151, 2, 300]]),
        sale('s2', '2026-12-12', 'vending', [[BUNDLE_151, 12, 132, 'pack']]),
      ],
    }),
    TODAY,
  );
  const p = d.products[BUNDLE_151.id];
  assert.ok(near(p.byChannel.facebook.profitPerItem, 100));
  assert.ok(near(p.byChannel.vending.profitPerItem, 16)); // 6 packs x $11 - $50
});

test('what you make on a bundle is worked out for whole bundles and single packs apart', () => {
  const d = compute(
    world({
      orders: [order('o1', '2026-12-01', [[BUNDLE_151, 10, 600]])],
      sales: [
        sale('s1', '2026-12-05', 'ebay', [[BUNDLE_151, 2, 340]], { fees: 45, shipping: 12 }),
        sale('s2', '2026-12-06', 'facebook', [[BUNDLE_151, 1, 160]]),
        sale('s3', '2026-12-07', 'vending', [[BUNDLE_151, 6, 180, 'pack']]),
      ],
    }),
    TODAY,
  );
  const { item, pack } = d.products[BUNDLE_151.id].sale;
  // Whole: (340 - 45 - 12 - 120) + (160 - 60) = 263 over 3 bundles
  assert.ok(near(item.profitEach, 263 / 3));
  assert.ok(near(item.costEach, 60));
  // Packs: 180 - 60 = 120 for a whole bundle's worth of packs
  assert.ok(near(pack.profitEach, 20));
});

test('what you make on a bundle stays unknown until its cost is known', () => {
  const d = compute(world({ sales: [sale('s1', '2026-12-05', 'ebay', [[BUNDLE_151, 1, 170]])] }), TODAY);
  assert.equal(d.products[BUNDLE_151.id].sale.item.profitEach, null);
});

test('changing how many keeps the price you typed', () => {
  const blank = { qty: 1, each: null, total: null };
  // The total first, then how many: what you paid stays.
  const paid = reprice(reprice(blank, { total: 640 }), { qty: 10 });
  assert.deepEqual([paid.each, paid.total], [64, 640]);
  // The price of one first: the total grows.
  const each = reprice(reprice(blank, { each: 48 }), { qty: 10 });
  assert.deepEqual([each.each, each.total], [48, 480]);
  // An emptied field, on the way to a new number, loses nothing.
  const halfway = reprice(paid, { qty: null });
  assert.deepEqual([halfway.each, halfway.total], [null, 640]);
  assert.equal(reprice(halfway, { qty: 8 }).each, 80);
  assert.equal(reprice(each, { each: null }).total, null);
  assert.equal(reprice(blank, { qty: 5 }).total, null);
  assert.equal(reprice({ ...blank, qty: 3 }, { each: 33.33 }).total, 99.99);
});
