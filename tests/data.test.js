import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeStates, emptyState, COLLECTIONS } from '../js/core/merge.js';
import { toCSV, calendarFile, googleCalendarLink } from '../js/core/export.js';

const state = (over) => ({ ...emptyState(), ...over });

test('changes made on two devices are both kept', () => {
  const phone = state({ sales: { a: { id: 'a', updatedAt: 5, total: 1 } } });
  const desk = state({ sales: { b: { id: 'b', updatedAt: 6, total: 2 } }, orders: { o: { id: 'o', updatedAt: 1 } } });
  const m = mergeStates(phone, desk);
  assert.deepEqual(Object.keys(m.state.sales).sort(), ['a', 'b']);
  assert.ok(m.state.orders.o);
  assert.equal(m.localChanged, true);
  assert.equal(m.remoteChanged, true);
});

test('the newest edit of the same record wins, whichever side it is on', () => {
  const old = state({ sales: { a: { id: 'a', updatedAt: 5, total: 1 } } });
  const fresh = state({ sales: { a: { id: 'a', updatedAt: 9, total: 7 } } });
  assert.equal(mergeStates(old, fresh).state.sales.a.total, 7);
  assert.equal(mergeStates(fresh, old).state.sales.a.total, 7);
  assert.equal(mergeStates(old, fresh).remoteChanged, false);
  assert.equal(mergeStates(fresh, old).localChanged, false);
});

test('a deleted record stays deleted after syncing with a device that still has it', () => {
  const gone = state({ sales: { a: { id: 'a', updatedAt: 9, deleted: true } } });
  const has = state({ sales: { a: { id: 'a', updatedAt: 5, total: 1 } } });
  assert.equal(mergeStates(has, gone).state.sales.a.deleted, true);
});

test('merging the same data changes nothing, and order does not matter', () => {
  const a = state({ sales: { a: { id: 'a', updatedAt: 5, x: 1 } } });
  const b = state({ sales: { a: { id: 'a', updatedAt: 5, x: 2 } } });
  assert.deepEqual(mergeStates(a, b).state, mergeStates(b, a).state);
  const same = mergeStates(a, structuredClone(a));
  assert.equal(same.localChanged || same.remoteChanged, false);
});

test('damaged or older files never break the app', () => {
  const m = mergeStates(state({}), { sales: { a: null, b: { id: 'b', updatedAt: 1 } }, junk: 5 });
  assert.deepEqual(Object.keys(m.state.sales), ['b']);
  for (const c of COLLECTIONS) assert.equal(typeof m.state[c], 'object');
  assert.ok(mergeStates(state({}), null).state);
});

test('CSV quotes commas and stops text from running as a formula', () => {
  const csv = toCSV(['Name', 'Total'], [['Bundle, sealed "new"', 12.5], ['=HYPERLINK("x")', -3]]);
  assert.equal(csv, 'Name,Total\r\n"Bundle, sealed ""new""",12.5\r\n"\'=HYPERLINK(""x"")",-3\r\n');
});

test('calendar reminder is a valid all-day event with an alert', () => {
  const ics = calendarFile({ id: 'p1', title: 'Order 151 Booster Bundle; again', date: '2026-12-28', notes: 'Limit 10, call first' });
  assert.match(ics, /DTSTART;VALUE=DATE:20261228\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20261229\r\n/);
  assert.match(ics, /SUMMARY:Order 151 Booster Bundle\\; again\r\n/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(googleCalendarLink({ title: 'A & B', date: '2026-12-28' }), /text=A(\+|%20)%26(\+|%20)B.*dates=20261228%2F20261229/);
});
