// Keeps your devices in step through a private GitHub repository that only you can open.
// data.json holds every record. files/ holds the receipts and screenshots.

import { useEffect, useState } from '../lib/preact.js';
import { FORMAT, stable } from './core/merge.js';
import { filesOf, forgetSynced, getBlob, markSynced, notSynced, setRemote } from './files.js';
import { absorb, setSettings, snapshot, whenChanged } from './store.js';

const API = 'https://api.github.com';
const PUSH_AFTER = 2500;
const CHECK_EVERY = 60_000;
export const REPO = 'packs-data';

/** kind: 'offline', 'key', 'missing', 'conflict', 'exists', 'busy', 'stopped' or 'other'. */
export class SyncError extends Error {
  constructor(message, kind = 'other', wait = 0) {
    super(message);
    this.kind = kind;
    this.wait = wait;
  }
}

/* ---------- what the rest of the app can see ---------- */

let status = { state: 'off', at: 0, message: '' };
const watchers = new Set();
function report(patch) {
  status = { ...status, message: '', kind: '', ...patch };
  watchers.forEach((f) => f());
}

export function useSync() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    watchers.add(f);
    return () => watchers.delete(f);
  }, []);
  return status;
}

/* ---------- talking to GitHub ---------- */

let trying = null; // a repository and key that are being checked, before they are saved
/** Where to sync to: { repo, token }. Nothing while sync is off or example data is showing. */
const link = () => (snapshot().demo ? null : trying || snapshot().settings.sync);

function explain(res, message) {
  const spent = res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(message);
  if ((res.status === 403 || res.status === 429) && (spent || res.status === 429)) {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 - Date.now();
    const wait = Number(res.headers.get('retry-after')) * 1000 || (reset > 0 && spent ? reset : 60_000);
    return new SyncError('GitHub asked for a short break. Packs will try again by itself.', 'busy', wait);
  }
  if (res.status === 401) return new SyncError('GitHub didn\u2019t accept your key. It may have run out. Make a new one and paste it here.', 'key');
  if (res.status === 403) return new SyncError('Your key can\u2019t save to this repository. Make a new one with Contents set to \u201cRead and write\u201d.', 'key');
  if (res.status === 404) return new SyncError('GitHub can\u2019t find that repository with this key. Check the name, and that the key is allowed to use it.', 'missing');
  if (res.status === 409) return new SyncError('Two devices saved at the same time.', 'conflict');
  if (res.status === 422) return new SyncError('GitHub already has a file with this name.', 'exists');
  return new SyncError('GitHub is having trouble. Packs will try again by itself.', 'busy', 60_000);
}

async function request(path, { token, method = 'GET', body, accept = 'application/vnd.github+json', etag }) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: accept,
        ...(etag && { 'If-None-Match': etag }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new SyncError('No internet right now. Your changes are safe here and will sync later.', 'offline');
  }
  if (res.ok || res.status === 304) return res;
  const { message = '' } = await res.json().catch(() => ({}));
  throw explain(res, message);
}

/** Stops when sync was turned off, the device was erased or example data came up in the meantime. */
function check(to) {
  const now = link();
  if (now?.repo !== to.repo || now.token !== to.token) throw new SyncError('Sync was turned off.', 'stopped');
}
async function ask(to, path, options) {
  check(to);
  const res = await request(`/repos/${to.repo}/${path}`, { ...options, token: to.token });
  check(to);
  return res;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** GitHub turns a save down when another one lands at the same moment. Waits a little longer each time and tries again. */
async function insist(work) {
  for (let tries = 0; ; tries++) {
    try {
      return await work();
    } catch (error) {
      if (error.kind !== 'conflict' || tries >= 5) throw error;
      await pause(400 * 2 ** tries * (0.5 + Math.random()));
    }
  }
}

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const fromBase64 = (text) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

/* ---------- one round of syncing ---------- */

let seen = { sha: null, etag: null }; // the version of data.json we last saw
let unsaved = true; // something here may be missing on GitHub

/** Brings in what other devices saved. Returns true when this device has something GitHub doesn't. */
async function pull(to) {
  let res;
  try {
    res = await ask(to, 'contents/data.json', { accept: 'application/vnd.github.object+json', etag: seen.etag });
  } catch (error) {
    if (error.kind !== 'missing') throw error;
    // A new, empty repository: it needs everything, receipts included.
    seen = { sha: null, etag: null };
    await forgetSynced();
    return true;
  }
  if (res.status === 304) return unsaved;
  const file = await res.json();
  // Over 1 MB, GitHub leaves the content out and it has to be asked for separately.
  const text = file.content
    ? fromBase64(file.content)
    : await (await ask(to, `git/blobs/${file.sha}`, { accept: 'application/vnd.github.raw+json' })).text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SyncError('The data file on GitHub is damaged. Open it on GitHub and go back to an older version from its history.');
  }
  if (data.format > FORMAT) throw new SyncError('Another device uses a newer version of Packs. Reload this page to update it.');
  check(to);
  seen = { sha: file.sha, etag: res.headers.get('etag') };
  // The first time it always saves, to be sure that the key may do that.
  unsaved = absorb(data) || !!trying;
  return unsaved;
}

async function push(to) {
  unsaved = false;
  try {
    const content = await toBase64(new Blob([JSON.stringify(stable(snapshot().state))]));
    const res = await ask(to, 'contents/data.json', { method: 'PUT', body: { message: 'Update', content, ...(seen.sha && { sha: seen.sha }) } });
    seen = { sha: (await res.json()).content.sha, etag: null };
  } catch (error) {
    unsaved = true;
    seen.etag = null;
    if (error.kind === 'exists') error.kind = 'conflict'; // another device made the first save
    throw error;
  }
}

async function pushFiles(to) {
  check(to);
  const used = new Map(filesOf(snapshot().state).map((f) => [f.id, f]));
  for (const id of await notSynced(to.repo)) {
    const file = used.get(id);
    const content = file && (await getBlob(file).then(toBase64).catch(() => ''));
    if (!content) continue; // not used, or the browser can't open it any more
    try {
      await insist(() => ask(to, `contents/files/${id}.${file.ext}`, { method: 'PUT', body: { message: 'Add a receipt', content } }));
    } catch (error) {
      if (error.kind !== 'exists') throw error; // it got there earlier
    }
    await markSynced(id, to.repo);
    await pause(1000); // GitHub asks for a second between saves
  }
}

async function round() {
  const to = link();
  if (!to) throw new SyncError('Sync was turned off.', 'stopped');
  await insist(async () => {
    if (!(await pull(to))) return;
    report({ state: 'busy' });
    await push(to);
  });
  await pushFiles(to);
}

let running = null;
let more = false;
let timer = 0;
let notBefore = 0;
const alone = (work) => (navigator.locks ? navigator.locks.request('packs-sync', work) : work());

/** Syncs now. If a round is already going, another one follows it. Gives back what went wrong, or null. */
export function syncNow() {
  clearTimeout(timer);
  if (!link()) return Promise.resolve(null);
  if (running) {
    more = true;
    return running;
  }
  if (!status.at) report({ state: 'busy' });
  running = alone(round)
    .then(
      () => {
        report({ state: 'ok', at: Date.now() });
        return null;
      },
      (error) => {
        if (error.kind === 'stopped') {
          if (status.state === 'busy') report({ state: status.at ? 'ok' : 'off' });
          return error;
        }
        if (!(error instanceof SyncError)) console.error(error);
        notBefore = Date.now() + (error.wait || 0);
        report({
          state: error.kind === 'offline' ? 'offline' : 'error',
          kind: error.kind || 'other',
          message: error instanceof SyncError ? error.message : 'Something went wrong while syncing. Packs will try again by itself.',
        });
        return error;
      },
    )
    .finally(() => {
      running = null;
      if (more) {
        more = false;
        soon();
      }
    });
  return running;
}

function soon(ms = PUSH_AFTER) {
  clearTimeout(timer);
  if (link()) timer = setTimeout(syncNow, Math.max(ms, notBefore - Date.now()));
}

/** Called once when the app starts. */
export function startSync() {
  setRemote(async (file) => {
    const to = link();
    if (!to) return null;
    const res = await ask(to, `contents/files/${file.id}.${file.ext}`, { accept: 'application/vnd.github.raw+json' }).catch(() => null);
    return res && { blob: await res.blob(), repo: to.repo };
  });
  whenChanged(() => {
    unsaved = true;
    soon();
  });
  const look = () => !document.hidden && Date.now() > notBefore && syncNow();
  document.addEventListener('visibilitychange', () => {
    // Save before the phone puts the app to sleep, and catch up when it wakes.
    if (Date.now() > notBefore && (document.hidden ? unsaved && status.at : Date.now() - status.at > 5000)) syncNow();
  });
  window.addEventListener('online', look);
  window.addEventListener('offline', () => link() && report({ state: 'offline' }));
  setInterval(look, CHECK_EVERY);
  syncNow();
}

/* ---------- connecting a device ---------- */

const clean = (repo) =>
  repo.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/\.git$/, '').replace(/^\/+|\/+$/g, '').replace(/\s+/g, '-') || REPO;

/** Checks the key and the repository, then does the first sync. Throws a SyncError if anything is off. */
export async function connect({ token, repo = REPO }) {
  const key = token.trim();
  if (!key) throw new SyncError('Paste your key first.', 'key');
  if (!/^[\x21-\x7e]+$/.test(key)) throw new SyncError('That doesn\u2019t look like a GitHub key. It starts with github_pat_', 'key');
  let full = clean(repo);
  if (!full.includes('/')) {
    const { login } = await (await request('/user', { token: key })).json();
    full = `${login}/${full}`;
  }
  const info = await (await request(`/repos/${full}`, { token: key })).json();
  if (!info.private) throw new SyncError(`${info.full_name} is public, so anyone could see your numbers. Make it private on GitHub, then try again.`);
  await running;
  const before = status;
  const next = { repo: info.full_name, token: key };
  trying = next;
  seen = { sha: null, etag: null };
  unsaved = true;
  notBefore = 0;
  const error = await syncNow();
  trying = null;
  if (!error) {
    setSettings({ sync: next });
    return;
  }
  seen = { sha: null, etag: null };
  if (error.kind !== 'stopped') report(before);
  throw error;
}

export function disconnect() {
  clearTimeout(timer);
  trying = null;
  setSettings({ sync: null });
  seen = { sha: null, etag: null };
  unsaved = true;
  report({ state: 'off', at: 0 });
}

/** The code that sets up another device. It holds the key, so it is only shown when asked for. */
export function deviceCode() {
  const { sync, claude } = snapshot().settings;
  const data = { r: sync.repo, t: sync.token, ...(claude?.key && { c: claude.key, m: claude.model }) };
  return btoa(JSON.stringify(data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const deviceLink = () => `${location.origin}${location.pathname}#connect=${deviceCode()}`;

/** Reads a code or a whole link. Returns { repo, token, claude } or null. */
export function readCode(text) {
  try {
    const code = text.trim().split('#connect=').pop().replace(/-/g, '+').replace(/_/g, '/');
    const { r, t, c, m } = JSON.parse(atob(code));
    if (typeof r !== 'string' || typeof t !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(r)) return null;
    return { repo: r, token: t, claude: typeof c === 'string' && c ? { key: c, model: m } : null };
  } catch {
    return null;
  }
}
