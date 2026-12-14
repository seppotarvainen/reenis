// The small catalogue can be read without loading any of the audio.
const database = 'reenis-offline:' + new URL('.', import.meta.url).pathname;

async function transaction(stores, mode, action) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onupgradeneeded = () => {
      for (const name of ['songs', 'catalogue']) open.result.createObjectStore(name, { keyPath: 'id' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      tx.onabort = () => reject(tx.error ?? new Error('Offline-tallennus keskeytyi.'));
      try {
        const request = action(name => tx.objectStore(name));
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally { db.close(); }
}

export const offlineSongs = () => transaction('catalogue', 'readonly', store => store('catalogue').getAll());
export const offlineSong = id => transaction('songs', 'readonly', store => store('songs').get(id));

export function removeOfflineSong(id) {
  return transaction(['songs', 'catalogue'], 'readwrite', store => {
    store('songs').delete(id);
    return store('catalogue').delete(id);
  });
}

export function storeOfflineSong({ id, data, tracks }) {
  // Replace both records atomically, retaining the old copy if storage runs out.
  return transaction(['songs', 'catalogue'], 'readwrite', store => {
    store('songs').put({ id, data, tracks });
    return store('catalogue').put({ id, title: data.title, count: tracks.length, saved: Date.now() });
  });
}

export async function prepareOffline() {
  let timeout;
  try {
    return await Promise.race([registerShell(), new Promise(resolve => {
      timeout = setTimeout(() => resolve(false), 30000);
    })]);
  } finally { clearTimeout(timeout); }
}

async function registerShell() {
  if (!globalThis.navigator?.serviceWorker || !globalThis.indexedDB) return false;
  const current = new URL(import.meta.url);
  if (!current.searchParams.has('v')) return false;
  const url = new URL('./sw.js', current);
  try {
    const registration = await navigator.serviceWorker.register(url, { updateViaCache: 'none' });
    const ready = await navigator.serviceWorker.ready;
    return ready.scope === registration.scope && ready.active?.scriptURL === url.href;
  } catch { return false; }
}
