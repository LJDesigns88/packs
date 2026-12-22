// Small builders so tests read like real life.
let clock = 0;
export const reset = () => (clock = 0);
const stamp = () => ++clock;

export const BUNDLE_151 = {
  id: 'p-151-booster-bundle',
  name: '151 Booster Bundle',
  set: '151',
  type: 'booster-bundle',
  packs: 6,
  updatedAt: 1,
};
export const BUNDLE_PE = {
  id: 'p-prismatic-evolutions-booster-bundle',
  name: 'Prismatic Evolutions Booster Bundle',
  set: 'Prismatic Evolutions',
  type: 'booster-bundle',
  packs: 6,
  updatedAt: 1,
};
export const CHANNELS = {
  ebay: { id: 'ebay', name: 'eBay', feePct: 13.25, feeFixed: 0.4, unit: 'item', updatedAt: 1 },
  facebook: { id: 'facebook', name: 'Facebook', feePct: 0, feeFixed: 0, unit: 'item', updatedAt: 1 },
  vending: { id: 'vending', name: 'Vending machine', feePct: 0, feeFixed: 0, unit: 'pack', updatedAt: 1 },
};

export function world({ orders = [], sales = [], moves = [], products = [BUNDLE_151, BUNDLE_PE], restocks = [], visits = [] } = {}) {
  const by = (list) => Object.fromEntries(list.map((r) => [r.id, r]));
  return {
    products: by(products),
    channels: { ...CHANNELS },
    orders: by(orders),
    sales: by(sales),
    moves: by(moves),
    visits: by(visits),
    restocks: by(restocks),
  };
}

export function order(id, date, items, extra = {}) {
  return {
    id,
    date,
    supplier: 'Card Supply Co',
    items: items.map(([product, qty, total], i) => ({ id: `${id}-${i}`, productId: product.id, qty, total })),
    shipping: 0,
    tax: 0,
    discount: 0,
    other: 0,
    arrived: true,
    arrivedOn: date,
    createdAt: stamp(),
    updatedAt: 1,
    ...extra,
  };
}

export function sale(id, date, channelId, items, extra = {}) {
  return {
    id,
    date,
    channelId,
    items: items.map(([product, qty, total, unit = 'item'], i) => ({
      id: `${id}-${i}`,
      productId: product.id,
      qty,
      total,
      unit,
    })),
    fees: 0,
    shipping: 0,
    createdAt: stamp(),
    updatedAt: 1,
    ...extra,
  };
}

export function move(id, date, product, qty, unit, from, to) {
  return { id, date, productId: product.id, qty, unit, from, to, createdAt: stamp(), updatedAt: 1 };
}

export const near = (actual, expected, digits = 2) =>
  Math.abs(actual - expected) < 0.5 * 10 ** -digits;
