// Receipts and screenshots, stored next to the data in the browser.

import { live } from './core/engine.js';
import { run } from './db.js';
import { newId } from './store.js';
import { shrink } from './read/image.js';

const urls = new Map();
let fetchRemote = async () => null;

/** Sync tells us how to fetch a receipt that was added on another device. It gives back { blob, repo } or null. */
export const setRemote = (f) => (fetchRemote = f);

const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'text/plain': 'txt', 'text/html': 'html' };

/** at: when it was last stored, so tidying up leaves anything recent alone. */
export const putFile = (stored) => run('files', 'readwrite', (s) => void s.put({ ...stored, at: Date.now() }));

/** Shrinks and stores a file. Returns the small note that is kept on the order or sale. Fails when there is no room. */
export async function keepFile(file) {
  let blob = file;
  if (/^image\//.test(file.type)) blob = await shrink(file).catch(() => file);
  const type = blob.type || (/\.pdf$/i.test(file.name || '') ? 'application/pdf' : 'application/octet-stream');
  const record = { id: newId('f'), name: file.name || 'Screenshot', type, ext: EXT[type] || 'bin', size: blob.size };
  await putFile({ ...record, blob, synced: '' }); // synced: the repository that has it
  return record;
}

export async function getBlob(file) {
  const saved = await run('files', 'readonly', (s) => s.get(file.id)).catch(() => null);
  if (saved) return saved.blob;
  const found = await fetchRemote(file);
  if (!found) return null;
  const typed = new Blob([found.blob], { type: file.type });
  await putFile({ ...file, blob: typed, synced: found.repo }).catch(() => {});
  return typed;
}

export async function urlOf(file) {
  if (!urls.has(file.id)) {
    const blob = await getBlob(file);
    if (!blob) return null;
    urls.set(file.id, URL.createObjectURL(blob));
  }
  return urls.get(file.id);
}

/** Every receipt and screenshot that belongs to an order or a sale. */
export const filesOf = (state) => [...live(state.orders), ...live(state.sales)].flatMap((r) => r.files || []);

export async function markSynced(id, repo) {
  const saved = await run('files', 'readonly', (s) => s.get(id));
  if (saved) await putFile({ ...saved, synced: repo });
}

/** Goes through the stored files one by one, so big ones are never all in memory. */
async function filter(test) {
  const ids = [];
  await run('files', 'readonly', (s) => {
    s.openCursor().onsuccess = ({ target: { result: at } }) => {
      if (!at) return;
      if (test(at.value)) ids.push(at.value.id);
      at.continue();
    };
  });
  return ids;
}

/** Files that this repository doesn't have yet. */
export const notSynced = (repo) => filter((f) => f.synced !== repo);

/** For when a repository turns out to be empty: every file has to go up again. */
export async function forgetSynced() {
  for (const id of await filter((f) => f.synced)) await markSynced(id, '');
}

/** Clears out files that were read but never saved with an order or sale. Anything from the last day stays. */
export async function tidy(state) {
  const used = new Set(filesOf(state).map((f) => f.id));
  const yesterday = Date.now() - 864e5;
  const old = await filter((f) => !used.has(f.id) && f.at < yesterday);
  if (old.length) await run('files', 'readwrite', (s) => old.forEach((id) => s.delete(id)));
}
