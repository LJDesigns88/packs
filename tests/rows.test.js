import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLines } from '../js/core/rows.js';

const word = (text, x, y, w = text.length * 10, h = 20) => ({ text, x0: x, y0: y, x1: x + w, y1: y + h });

test('words on the same height become one line, wide gaps become columns', () => {
  const lines = toLines([
    word('$450.00', 900, 101),
    word('151', 0, 100),
    word('Booster', 36, 99),
    word('Bundle', 112, 100),
    word('10', 600, 102),
  ]);
  assert.deepEqual(lines, ['151 Booster Bundle\t10\t$450.00']);
});

test('lines come out top to bottom', () => {
  const lines = toLines([word('Total', 0, 200), word('Invoice', 0, 0), word('Date', 0, 100)]);
  assert.deepEqual(lines, ['Invoice', 'Date', 'Total']);
});

test('small text next to big text stays on its own line', () => {
  const lines = toLines([
    word('$150.00', 0, 0, 200, 60),
    word('Sold', 0, 80, 40, 16),
    word('Dec', 50, 80, 30, 16),
    word('Buyer', 0, 104, 50, 16),
  ]);
  assert.deepEqual(lines, ['$150.00', 'Sold Dec', 'Buyer']);
});

test('a slightly tilted photo still lines up', () => {
  const tilt = 0.035;
  const make = (text, x, y) => word(text, x, y + x * tilt);
  const lines = toLines(
    [make('Ascended', 0, 0), make('Heroes', 90, 0), make('5', 700, 0), make('$225.00', 1000, 0), make('Subtotal', 0, 34), make('$225.00', 1000, 34)],
    { slope: tilt },
  );
  assert.deepEqual(lines, ['Ascended Heroes\t5\t$225.00', 'Subtotal\t$225.00']);
});

test('letters drawn one by one in a PDF are joined back into words', () => {
  const lines = toLines([word('Inv', 0, 0, 30), word('oice', 30, 0, 40), word('#1042', 78, 0, 50)], { tight: true });
  assert.deepEqual(lines, ['Invoice #1042']);
});
