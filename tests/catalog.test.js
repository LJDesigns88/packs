import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe as read, matchProduct, suggest, makeProduct, monogram, stockText, unitNoun } from '../js/core/catalog.js';
import { BUNDLE_151, BUNDLE_PE } from './helpers.js';

const cases = [
  ['Pokemon TCG: Scarlet & Violet 151 Booster Bundle', '151 Booster Bundle', 6],
  ['Pokémon Scarlet & Violet—151 Booster Bundle Box (6 Packs) NEW SEALED', '151 Booster Bundle', 6],
  ['PKM SV3.5 Booster Bundle', '151 Booster Bundle', 6],
  ['Mega Evolution - Ascended Heroes Booster Bundle', 'Ascended Heroes Booster Bundle', 6],
  ['Pokemon Prismatic Evolutions Booster Bundle SV8.5 Factory Sealed', 'Prismatic Evolutions Booster Bundle', 6],
  ['Prismatic Evolutions ETB', 'Prismatic Evolutions Elite Trainer Box', 9],
  ['Destined Rivals Pokemon Center Elite Trainer Box', 'Destined Rivals Pokémon Center Elite Trainer Box', 11],
  ['Surging Sparks Booster Display Box 36 packs', 'Surging Sparks Booster Box', 36],
  ['Pokemon TCG Mega Evolution Phantasmal Flames 3-Pack Blister', 'Phantasmal Flames 3-Pack Blister', 3],
  ['Pokemon 151 booster pack', '151 Booster Pack', 1],
  ['Pokemon Mega Evolution Booster Bundle', 'Mega Evolution Booster Bundle', 6],
  // text read from a photo is rarely perfect
  ['Pokernon Prisrnatic Evolutlons Booster Bundle', 'Prismatic Evolutions Booster Bundle', 6],
  ['Ascended Heros Booster Bundie', 'Ascended Heroes Booster Bundle', 6],
];
for (const [text, name, packs] of cases) {
  test(`reads "${text}"`, () => {
    const g = read(text);
    assert.equal(g.name, name);
    assert.equal(g.packs, packs);
  });
}

test('151 is a set name, not a price or an order number', () => {
  assert.notEqual(read('Booster Bundle $151.00').set, '151');
  assert.notEqual(read('Order #151 Booster Bundle').set, '151');
});

test('matches an invoice line to a product you already have', () => {
  const have = [BUNDLE_151, BUNDLE_PE];
  assert.equal(matchProduct('POKEMON SV 151 BOOSTER BUNDLE EN', have)?.id, BUNDLE_151.id);
  assert.equal(matchProduct('Prismatic Evo Booster Bundle', have)?.id, BUNDLE_PE.id);
  assert.equal(matchProduct('Prismatic Evolutions ETB', have), null);
  assert.equal(matchProduct('Shipping', have), null);
});

test('matches products you named yourself, and names you taught it', () => {
  const custom = { id: 'x', name: 'Charizard Lunchbox', packs: 1, aliases: ['CHZ-LB-25'] };
  assert.equal(matchProduct('Pokemon Charizard Lunchbox 2025', [custom])?.id, 'x');
  assert.equal(matchProduct('CHZ-LB-25 case item', [custom])?.id, 'x');
});

test('suggests products while typing, yours first', () => {
  const names = suggest('pris', [BUNDLE_151, BUNDLE_PE]).map((s) => s.name);
  assert.equal(names[0], 'Prismatic Evolutions Booster Bundle');
  assert.ok(names.includes('Prismatic Evolutions Elite Trainer Box'));
  assert.equal(suggest('ascended etb', [])[0].name, 'Ascended Heroes Elite Trainer Box');
  assert.equal(suggest('delta reign bundle', [])[0].name, 'Delta Reign Booster Bundle');
});

test('the same product made on two devices gets the same id', () => {
  assert.equal(makeProduct('Prismatic Evolutions Booster Bundle').id, BUNDLE_PE.id);
  assert.equal(makeProduct('pokemon prismatic evolutions booster bundle').id, BUNDLE_PE.id);
});

test('short tile labels', () => {
  assert.equal(monogram(BUNDLE_151), '151');
  assert.equal(monogram(BUNDLE_PE), 'PE');
  assert.equal(monogram({ name: 'Charizard Lunchbox' }), 'CL');
});

test('stock reads like a person would say it', () => {
  assert.equal(stockText(60, BUNDLE_151), '10 bundles');
  assert.equal(stockText(64, BUNDLE_151), '10 bundles, 4 packs');
  assert.equal(stockText(5, BUNDLE_151), '5 packs');
  assert.equal(stockText(6, BUNDLE_151), '1 bundle');
  assert.equal(stockText(0, BUNDLE_151), 'None');
  assert.equal(stockText(3, { name: '151 Booster Pack', type: 'booster-pack', packs: 1 }), '3 packs');
  assert.equal(unitNoun({ type: 'elite-trainer-box' }, 2), 'boxes');
});
