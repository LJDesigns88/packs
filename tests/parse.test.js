import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOrder, readSale, detectKind } from '../js/core/parse.js';
import { BUNDLE_151, BUNDLE_PE, CHANNELS } from './helpers.js';

const ctx = {
  products: [BUNDLE_151, BUNDLE_PE],
  suppliers: ['Card Supply Co'],
  channels: Object.values(CHANNELS),
  today: '2026-12-22',
};
const lines = (text) => text.trim().split('\n').map((l) => l.replace(/ {3,}/g, '\t'));
const brief = (r) => r.items.map((i) => [i.product.name, i.qty, i.total]);

test('invoice table: every column, shipping and total', () => {
  const r = readOrder(lines(`
Card Supply Co
Invoice #10452
Date: December 14, 2026
Bill to
Description      Qty   Unit price   Amount
Pokemon TCG: Scarlet & Violet 151 Booster Bundle   10   $48.00   $480.00
Pokemon TCG: Prismatic Evolutions Booster Bundle   5   $45.00   $225.00
Subtotal   $705.00
Shipping   $24.50
Tax   $0.00
Total   $729.50
Amount paid   $729.50`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 10, 480], ['Prismatic Evolutions Booster Bundle', 5, 225]]);
  assert.equal(r.items[0].product.id, BUNDLE_151.id);
  assert.equal(r.shipping, 24.5);
  assert.equal(r.tax, 0);
  assert.equal(r.total, 729.5);
  assert.equal(r.date, '2026-12-14');
  assert.equal(r.number, '10452');
  assert.equal(r.supplier, 'Card Supply Co');
});

test('order email: "x 10" with a line total, and a discount code', () => {
  const r = readOrder(lines(`
Thank you for your purchase!
Order #SC-20931
Order summary
Pokémon 151 Booster Bundle × 10   $480.00
Ascended Heroes Booster Bundle × 4   $220.00
Subtotal   $700.00
Discount (WHOLESALE5)   -$35.00
Shipping   $18.00
Taxes   $0.00
Total   $683.00 USD`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 10, 480], ['Ascended Heroes Booster Bundle', 4, 220]]);
  assert.equal(r.discount, 35);
  assert.equal(r.shipping, 18);
  assert.equal(r.total, 683);
  assert.equal(r.number, 'SC-20931');
});

test('receipt with the quantity and price under the name', () => {
  const r = readOrder(lines(`
Receipt
Paid Dec 3, 2026
Prismatic Evolutions Booster Bundle
Qty 6, Unit price $44.50
$267.00
Total   $267.00`), ctx);
  assert.deepEqual(brief(r), [['Prismatic Evolutions Booster Bundle', 6, 267]]);
  assert.equal(r.date, '2026-12-03');
});

test('store order page: long order number, tax, price each', () => {
  const r = readOrder(lines(`
Order placed December 8, 2026
Order # 113-4729301-2938471
Pokemon TCG: Mega Evolution Ascended Heroes Booster Bundle (6 Packs)
Sold by: Card Kingdom LLC
$38.99
Qty: 2
Item(s) Subtotal:   $77.98
Shipping & Handling:   $0.00
Total before tax:   $77.98
Estimated tax to be collected:   $6.78
Grand Total:   $84.76`), ctx);
  assert.deepEqual(brief(r), [['Ascended Heroes Booster Bundle', 2, 77.98]]);
  assert.equal(r.tax, 6.78);
  assert.equal(r.total, 84.76);
  assert.equal(r.number, '113-4729301-2938471');
  assert.equal(r.supplier, 'Card Kingdom LLC');
  assert.equal(r.date, '2026-12-08');
});

test('text message style: 10x 151 bundles @ 47', () => {
  const r = readOrder(lines(`
10x 151 booster bundles @ $47 = $470
5x prismatic booster bundles @ $45 = $225
total $695`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 10, 470], ['Prismatic Evolutions Booster Bundle', 5, 225]]);
  assert.equal(r.total, 695);
});

test('numbered invoice rows, thousands, due date ignored', () => {
  const r = readOrder(lines(`
INVOICE
Invoice no.: 1047
Invoice date: 12/01/2026
Due date: 12/15/2026
1.   Pokemon 151 Bundle   12   $47.50   $570.00
2.   Ascended Heroes Bundle   24   $41.00   $984.00
Subtotal   $1,554.00
Sales tax   $0.00
Shipping   $32.10
Total   $1,586.10`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 12, 570], ['Ascended Heroes Booster Bundle', 24, 984]]);
  assert.equal(r.total, 1586.1);
  assert.equal(r.date, '2026-12-01');
  assert.equal(r.number, '1047');
});

test('a product name split over two lines, and unclear text from a photo', () => {
  const r = readOrder(lines(`
Card Supply Co
lnvoice # 2291
Dec 10, 2026
Pokemon TCG: Scarlet & Violet -
151 Booster Bundle   1O   $48.OO   S480.00
Sub total   $48O.00
Freight   $12.00
Card fee (3%)   $14.40
TOTAL   $506.40`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 10, 480]]);
  assert.equal(r.shipping, 12);
  assert.equal(r.other, 14.4);
  assert.equal(r.total, 506.4);
});

test('only a unit price is shown, so the subtotal settles it', () => {
  const r = readOrder(lines(`
151 Booster Bundle   Qty 3   $50.00
Prismatic Evolutions Booster Bundle   Qty 2   $45.00
Subtotal   $240.00
Total   $240.00`), ctx);
  assert.deepEqual(brief(r), [['151 Booster Bundle', 3, 150], ['Prismatic Evolutions Booster Bundle', 2, 90]]);
});

test('eBay order page: price, fees, label and earnings', () => {
  const r = readSale(lines(`
Order details
eBay
Order number 12-12345-67890
Date sold Dec 18, 2026
Buyer pokefan88
Pokemon 151 Booster Bundle Factory Sealed English SV3.5
Quantity 1
What your buyer paid
Subtotal   $169.99
Shipping   $5.99
Sales tax   $14.08
Order total   $190.06
What you earned
Order total   $190.06
Sales tax   -$14.08
Transaction fees   -$25.58
Ad fee standard   -$3.40
Shipping label   -$5.21
Order earnings   $141.79`), ctx);
  assert.equal(r.channelId, 'ebay');
  assert.deepEqual(brief(r), [['151 Booster Bundle', 1, 169.99]]);
  assert.equal(r.shipCharged, 5.99);
  assert.equal(r.fees, 28.98);
  assert.equal(r.shipping, 5.21);
  assert.equal(r.date, '2026-12-18');
  assert.equal(r.number, '12-12345-67890');
});

test('eBay with the fee breakdown open does not count fees twice', () => {
  const r = readSale(lines(`
eBay
Prismatic Evolutions Booster Bundle
Item price   $100.00
Order total   $100.00
Final value fee (13.25%)   -$13.25
Final value fee - fixed   -$0.40
Transaction fees   -$13.65
Order earnings   $86.35`), ctx);
  assert.equal(r.fees, 13.65);
  assert.equal(r.items[0].total, 100);
});

test('"You made the sale" email', () => {
  const r = readSale(lines(`
You made the sale!
Pokemon 151 Booster Bundle Factory Sealed
Sold: $164.99
Order: 12-55555-67890
Date sold: Dec 18, 2026
Buyer: pokefan88
Quantity sold: 1
eBay Inc.`), ctx);
  assert.equal(r.items[0].total, 164.99);
  assert.equal(r.items[0].product.id, BUNDLE_151.id);
  assert.equal(r.channelId, 'ebay');
  assert.equal(r.date, '2026-12-18');
});

test('Facebook Marketplace shipped order', () => {
  const r = readSale(lines(`
Marketplace
Order details
Pokemon 151 booster bundle
Sold on December 12
Item price   $140.00
Selling fee   -$14.00
Your payout   $126.00`), ctx);
  assert.equal(r.channelId, 'facebook');
  assert.equal(r.items[0].total, 140);
  assert.equal(r.fees, 14);
  assert.equal(r.date, '2026-12-12');
});

test('Facebook local listing marked as sold', () => {
  const r = readSale(lines(`
Marketplace
Your listings
Pokemon Prismatic Evolutions Booster Bundle
$95 · Sold`), ctx);
  assert.equal(r.channelId, 'facebook');
  assert.equal(r.items[0].total, 95);
  assert.equal(r.fees, null);
});

test('a place you have not added yet keeps its name', () => {
  const r = readSale(lines(`
Whatnot
Order #8812345
Prismatic Evolutions Booster Bundle
Sold price   $92.00
Commission (8%)   -$7.36
Payment processing   -$3.12
Net earnings   $81.52`), ctx);
  assert.equal(r.channelId, null);
  assert.equal(r.channelName, 'Whatnot');
  assert.equal(r.fees, 10.48);
  assert.equal(r.items[0].total, 92);
});

test('your own store order: two of one item', () => {
  const r = readSale(lines(`
#1042   Paid   Unfulfilled
December 16, 2026 at 3:12 pm from Online Store
Ascended Heroes Booster Bundle
$89.99 × 2   $179.98
Subtotal   2 items   $179.98
Shipping   Standard   $6.99
Taxes   $0.00
Total   $186.97`), ctx);
  assert.deepEqual(brief(r), [['Ascended Heroes Booster Bundle', 2, 179.98]]);
  assert.equal(r.shipCharged, 6.99);
  assert.equal(r.date, '2026-12-16');
});

test('earnings settle the fees when the fee lines are hidden', () => {
  const r = readSale(lines(`
eBay
151 Booster Bundle
Sold for   $150.00
Order earnings   $129.70`), ctx);
  assert.equal(r.fees, 20.3);
});

test('tells a purchase from a sale', () => {
  assert.equal(detectKind(lines(`Invoice #1\nBill to\n151 Booster Bundle   10   $48.00   $480.00\nTotal   $480.00`)), 'order');
  assert.equal(detectKind(lines(`Order confirmation\nThank you for your order\nTotal   $480.00`)), 'order');
  assert.equal(detectKind(lines(`Order details\nWhat your buyer paid\nOrder earnings   $141.79`)), 'sale');
  assert.equal(detectKind(lines(`You made the sale!\nSold: $164.99`)), 'sale');
  assert.equal(detectKind(lines(`Marketplace\n151 bundle\n$95 · Sold`)), 'sale');
});

test('nothing useful in the picture is reported as empty, not invented', () => {
  const r = readOrder(lines(`Hello\nThis is a photo of a dog`), ctx);
  assert.equal(r.items.length, 0);
  assert.equal(r.total, null);
  assert.equal(r.date, null);
});

test('long names that wrap under the numbers, next to an item code', () => {
  const r = readOrder(lines(`
Item   SKU   Qty   Price   Total
Pokemon Prismatic Evolutions   PKM-10025   12   39.99   479.88
Booster Bundle Box
Pokemon TCG Scarlet and Violet   PKM-85544   5   52.00   260.00
151 Booster Bundle Box
Subtotal   739.88
Order total   739.88`), ctx);
  assert.deepEqual(brief(r), [['Prismatic Evolutions Booster Bundle', 12, 479.88], ['151 Booster Bundle', 5, 260]]);
  assert.equal(r.items[0].product.id, BUNDLE_PE.id);
});

test('numbers printed beside the middle line of a wrapped name', () => {
  const r = readOrder(lines(`
Description   Qty   Rate   Amount
Pokemon Prismatic Evolutions Booster
8   $40.00   $320.00
Bundle
Pokemon Prismatic Evolutions Elite
Trainer Box   2   $70.00   $140.00
Total   $460.00`), ctx);
  assert.deepEqual(brief(r), [
    ['Prismatic Evolutions Booster Bundle', 8, 320],
    ['Prismatic Evolutions Elite Trainer Box', 2, 140],
  ]);
});

test('a product it has never seen keeps a clean name, without codes and counts', () => {
  const r = readOrder(lines(`
Item   SKU   Qty   Price   Total
Ultra Pro 9-Pocket Binder Pages   UP-2231   3   $12.00   $36.00
Total   $36.00`), ctx);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].isNew, true);
  assert.match(r.items[0].product.name, /^Ultra Pro 9 Pocket Binder Pages$/i);
  assert.equal(r.items[0].qty, 3);
});

test('TCGplayer seller page', () => {
  const text = lines(`
TCGplayer Seller Portal
Order Number: AB12CD34-EF5678-90AB1
Order Date: 12/7/2026
Description   Price   Quantity   Total
Pokemon SV: Prismatic Evolutions Booster Bundle Unopened   $61.50   2   $123.00
Product Amount   $123.00
Shipping Amount   $5.99
Order Amount   $128.99
Fee Amount   -$17.05
Net Amount   $111.94`);
  assert.equal(detectKind(text), 'sale');
  const r = readSale(text, ctx);
  assert.deepEqual(brief(r), [['Prismatic Evolutions Booster Bundle', 2, 123]]);
  assert.equal(r.fees, 17.05);
  assert.equal(r.shipCharged, 5.99);
  assert.equal(r.channelName, 'TCGplayer');
});
