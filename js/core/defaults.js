// What a brand-new copy of the site starts with. Everything here can be changed in Settings.
// updatedAt is 1 so any later edit, on any device, wins over it.

import { makeProduct } from './catalog.js';

const base = { createdAt: 1, updatedAt: 1 };
const byId = (list) => Object.fromEntries(list.map((r) => [r.id, r]));

export const CHANNELS = byId([
  { id: 'ebay', name: 'eBay', kind: 'ebay', feePct: 13.25, feeFixed: 0.4, unit: 'item', holds: false, order: 1, ...base },
  { id: 'facebook', name: 'Facebook', kind: 'facebook', feePct: 0, feeFixed: 0, unit: 'item', holds: false, order: 2, ...base },
  { id: 'vending', name: 'Vending machine', kind: 'vending', feePct: 0, feeFixed: 0, unit: 'pack', holds: true, order: 3, ...base },
  { id: 'site', name: 'My site', kind: 'site', feePct: 2.9, feeFixed: 0.3, unit: 'item', holds: false, order: 4, ...base },
  { id: 'person', name: 'In person', kind: 'person', feePct: 0, feeFixed: 0, unit: 'item', holds: false, order: 5, ...base },
]);

export const PRODUCTS = byId(
  ['151 Booster Bundle', 'Ascended Heroes Booster Bundle', 'Prismatic Evolutions Booster Bundle'].map((name) => makeProduct(name, base)),
);
