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

const base = new URL('.', import.meta.url);
const workerURL = new URL('sw.js', base);
const version = new URL(import.meta.url).search;

export async function prepareOffline() {
  if (!globalThis.navigator?.serviceWorker || !globalThis.indexedDB || !version) return false;
  let timeout;
  try {
    const sw = navigator.serviceWorker;
    const existing = await sw.getRegistration(base.href);
    const valid = registration => registration?.scope === base.href &&
      registration.active?.scriptURL === workerURL.href;
    // An installed app must start even when an update check cannot reach Pages.
    if (valid(existing)) {
      if (navigator.onLine !== false) void existing.update().catch(() => {});
      return true;
    }
    await sw.register(workerURL, { updateViaCache: 'none' });
    return valid(await Promise.race([sw.ready, new Promise(resolve => {
      timeout = setTimeout(() => resolve(null), 30000);
    })]));
  } catch { return false; }
  finally { clearTimeout(timeout); }
}

export async function checkShell(repair = false) {
  const worker = globalThis.navigator?.serviceWorker?.controller;
  if (!worker || worker.scriptURL !== workerURL.href) return false;
  const channel = new MessageChannel();
  let timeout;
  try {
    return await new Promise(resolve => {
      timeout = setTimeout(() => resolve(false), repair ? 30000 : 4000);
      channel.port1.onmessage = event => resolve(event.data?.ready === true);
      worker.postMessage({ type: 'check-shell', version, repair }, [channel.port2]);
    });
  } catch { return false; }
  finally { clearTimeout(timeout); channel.port1.close(); }
}
