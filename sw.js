// Makes Packs open without internet.
// With internet you always get the newest files, so a change you make on GitHub shows up on the next refresh.

const CACHE = 'packs-1';
const WAIT = 3000; // on a very slow connection, open the saved copy after this long
const home = new URL('./', self.location).href;

/** Big files that rarely change: open the saved copy first and refresh it quietly. */
const isLibrary = (url) => url.startsWith(`${home}lib/`) || url.startsWith(`${home}assets/`);

const newest = async (url) => {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok || res.redirected) throw new Error(`${res.status} ${url}`);
  const copy = res.clone();
  const cache = await caches.open(CACHE);
  await cache.put(url, copy);
  return res;
};
const saved = async (url) => (await caches.open(CACHE)).match(url);

/** Pages that opened from the saved copy keep using it, so old and new files never mix. */
const offlinePages = new Set();

async function openPage(event) {
  const late = new Promise((resolve) => setTimeout(resolve, WAIT, null));
  const fresh = newest(home).catch(() => null);
  event.waitUntil(fresh);
  const res = await Promise.race([fresh, late]);
  if (res) return res;
  const copy = await saved(home);
  if (copy) {
    offlinePages.add(event.resultingClientId);
    return copy;
  }
  return (await fresh) || Response.error();
}

async function getFile(event, url) {
  if (isLibrary(url) || offlinePages.has(event.clientId)) {
    const copy = await saved(url);
    if (copy) {
      event.waitUntil(newest(url).catch(() => {}));
      return copy;
    }
  }
  return newest(url).catch(async () => (await saved(url)) || fetch(event.request));
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const page = await (await newest(home)).clone().text();
      const files = [...page.matchAll(/(?:href|src)="([\w./-]+)"/g)].map((m) => new URL(m[1], home).href);
      await Promise.allSettled(files.map(newest));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('packs-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = request.url.split(/[?#]/)[0];
  if (request.method !== 'GET' || !url.startsWith(home)) return; // GitHub and Claude are never saved here
  if (request.mode === 'navigate') {
    if (url === home || url === `${home}index.html`) event.respondWith(openPage(event));
    return;
  }
  event.respondWith(getFile(event, url));
});
