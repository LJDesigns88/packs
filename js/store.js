// The app's data: kept in memory, saved in the browser after every change, shared between tabs.

import { useEffect, useState } from '../lib/preact.js';
import { compute, live } from './core/engine.js';
import { CHANNELS, PRODUCTS } from './core/defaults.js';
import { todayISO } from './core/format.js';
import { COLLECTIONS, emptyState, mergeStates } from './core/merge.js';
import { getKey, run, updateKey } from './db.js';

const listeners = new Set();
const tabs = 'BroadcastChannel' in self ? new BroadcastChannel('packs') : null;

let state = emptyState();
let settings = { sync: null, claude: null, lastChannel: '' };
let version = 0;
let demo = false;
let problem = '';
let cache = { version: -1 };
let onChange = () => {};

const tell = () => {
  version++;
  listeners.forEach((f) => f());
};

const withDefaults = (s) => ({
  ...s,
  channels: { ...CHANNELS, ...s.channels },
  products: { ...PRODUCTS, ...s.products },
});

/** Opens what is saved in this browser. Also the way back from the example data. */
export async function load() {
  const [saved, prefs] = await Promise.all([getKey('state'), getKey('settings')]).catch(() => {
    problem = 'This browser isn\u2019t letting Packs save. Turn off private browsing, or use another browser.';
    return [];
  });
  demo = false;
  state = withDefaults(mergeStates(emptyState(), saved).state);
  settings = { ...settings, ...prefs };
  tell();
}

async function save() {
  if (demo) return;
  const mine = state; // example data may take its place while this is waiting
  try {
    // Another tab may have saved something since: keep both.
    const merged = await updateKey('state', (saved) => mergeStates(mine, saved).state);
    const { state: next, localChanged } = mergeStates(state, merged);
    if (localChanged && !demo) {
      state = next;
      tell();
    }
    problem = '';
    tabs?.postMessage('saved');
    navigator.storage?.persist?.().catch(() => {});
  } catch {
    problem = 'The last change could not be saved on this device. Free up some space, then try again.';
    tell();
  }
}

tabs?.addEventListener('message', async ({ data }) => {
  if (data === 'erased') return location.reload(); // or this tab would save everything back
  const [saved, prefs] = await Promise.all([getKey('state'), getKey('settings')]).catch(() => []);
  if (demo) return;
  state = withDefaults(mergeStates(state, saved).state);
  settings = { ...settings, ...prefs };
  tell();
});

/** Lets the sync code hear about local changes. */
export const whenChanged = (f) => (onChange = f);

const stampOf = (before) => Math.max(Date.now(), (before?.updatedAt || 0) + 1);

/**
 * Saves a list of [collection, record] together. Returns a function that undoes it.
 * A record with deleted: true removes it.
 */
export function commit(changes) {
  const before = changes.map(([name, r]) => [name, state[name][r.id] || { id: r.id, deleted: true }]);
  const next = { ...state };
  for (const [name, record] of changes) {
    const old = state[name][record.id];
    const updatedAt = stampOf(old);
    next[name] = {
      ...next[name],
      [record.id]: record.deleted
        ? { id: record.id, deleted: true, updatedAt }
        : { ...record, createdAt: record.createdAt || old?.createdAt || updatedAt, updatedAt },
    };
  }
  state = next;
  tell();
  save();
  if (!demo) onChange();
  return () => commit(before);
}

/** Takes in data from GitHub or a backup file. Returns true when this device had something newer. */
export function absorb(remote) {
  if (demo) return false;
  const { state: merged, localChanged, remoteChanged } = mergeStates(state, remote);
  if (localChanged) {
    state = withDefaults(merged);
    tell();
    save();
  }
  return remoteChanged;
}

/** Brings a backup back, along with anything in it that was deleted since. */
export function restore(backup) {
  const gone = COLLECTIONS.flatMap((name) => live(backup[name]).filter((r) => state[name][r.id]?.deleted).map((r) => [name, r]));
  absorb(backup);
  commit(gone);
}

export function setSettings(patch) {
  settings = { ...settings, ...patch };
  tell();
  // Only what changed is written, so another tab's change stays.
  updateKey('settings', (saved) => ({ ...saved, ...patch })).then(() => tabs?.postMessage('saved')).catch(() => {});
}

export function startDemo(example) {
  demo = true;
  state = withDefaults(example);
  tell();
}

export async function eraseDevice() {
  await run('files', 'readwrite', (s) => void s.clear());
  await run('kv', 'readwrite', (s) => void s.clear());
  settings = { sync: null, claude: null, lastChannel: '' };
  state = withDefaults(emptyState());
  tell();
  tabs?.postMessage('erased');
}

export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** What the numbers would be if `changes` were saved. Used for live previews. */
export function preview(changes) {
  const next = { ...state };
  for (const [name, r] of changes) next[name] = { ...next[name], [r.id]: { createdAt: Infinity, ...r } };
  return compute(next, todayISO());
}

export function snapshot() {
  const today = todayISO();
  if (cache.version !== version || cache.today !== today) {
    const derived = compute(state, today);
    const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0));
    cache = {
      version,
      today,
      state,
      derived,
      settings,
      demo,
      problem,
      products: live(state.products).sort((a, b) => a.name.localeCompare(b.name)),
      channels: live(state.channels).sort((a, b) => (a.order || 99) - (b.order || 99)),
      orders: live(state.orders).sort(byDate),
      sales: live(state.sales).sort(byDate),
      moves: live(state.moves).sort(byDate),
      suppliers: [...new Set(live(state.orders).sort(byDate).map((o) => o.supplier).filter(Boolean))],
    };
    cache.isEmpty = !cache.orders.length && !cache.sales.length;
  }
  return cache;
}

/** The current data, and a re-render whenever it changes. */
export function useApp() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    listeners.add(f);
    return () => listeners.delete(f);
  }, []);
  return snapshot();
}

// A new day can start while the app is open.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && cache.today && cache.today !== todayISO()) tell();
});

export { COLLECTIONS };
