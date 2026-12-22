// A small wrapper around the browser's built-in database.

let opening = null;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('packs', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('kv');
      request.result.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      db.onclose = () => (opening = null);
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
  opening.catch(() => (opening = null));
  return opening;
}

/** Runs `work(store)` in one transaction. If it returns a request, its result is passed back. */
export async function run(name, mode, work, retry = true) {
  const db = await open();
  let tx;
  try {
    tx = db.transaction(name, mode);
  } catch (error) {
    // Phones sometimes drop the connection while the app sleeps.
    opening = null;
    if (retry) return run(name, mode, work, false);
    throw error;
  }
  return new Promise((resolve, reject) => {
    const out = work(tx.objectStore(name));
    tx.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : out);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('The browser could not save.'));
  });
}

export const getKey = (key) => run('kv', 'readonly', (s) => s.get(key));

/** Reads a value, changes it and writes it back without letting another tab slip in between. */
export const updateKey = (key, change) => {
  let result;
  return run('kv', 'readwrite', (s) => {
    const request = s.get(key);
    request.onsuccess = () => {
      result = change(request.result);
      s.put(result, key);
    };
  }).then(() => result);
};
