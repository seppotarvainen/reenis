import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { Drive } from '../dist/drive.mjs';
import { playbackRates, readSignal, projectRoom } from '../dist/ensemble.mjs';

test('lead and guest use the same five percentage point steps', () => {
  assert.deepEqual(playbackRates, [1,.95,.9,.85,.8,.75,.7,.65,.6,.55,.5]);
  const signal = { kind: 'reenis-yhteissoitto', version: 2, run: '1', sentAt: 0, beacon: 1,
    song: { id: 'song', title: 'Biisi', duration: 100 }, command: { mode: 'play', position: 0, startAt: 100 } };
  for (const rate of playbackRates) {
    signal.command.rate = rate;
    assert.equal(projectRoom(readSignal(signal), 10100).time, 10 * rate);
  }
  signal.command.rate = .93;
  assert.throws(() => readSignal(signal));
});

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key) };
}

test('Drive requests both grants together, rejects partial access and remembers only by choice', async () => {
  globalThis.sessionStorage = storage();
  globalThis.localStorage = storage();
  let granted = ['https://www.googleapis.com/auth/drive.file'];
  let prompt;
  globalThis.google = { accounts: { oauth2: {
    initTokenClient(options) {
      assert.equal(options.scope, 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly');
      return { requestAccessToken(request) {
        prompt = request.prompt;
        options.callback({ access_token: 'mock', expires_in: 3600 });
      } };
    },
    hasGrantedAllScopes: (_, ...scopes) => scopes.every(scope => granted.includes(scope))
  } } };
  const drive = new Drive();
  await assert.rejects(drive.authorize('client'), /molemmat/);
  assert.equal(drive.connected, false);
  granted.push('https://www.googleapis.com/auth/drive.readonly');
  await drive.authorize('client');
  assert.equal(prompt, '');
  assert.equal(new Drive().restoreAuthorization('client'), true);
  globalThis.sessionStorage = storage();
  assert.equal(new Drive().restoreAuthorization('client'), false);
  drive.rememberDevice(true);
  assert.equal(new Drive().restoreAuthorization('other'), false);
  assert.equal(new Drive().restoreAuthorization('client'), true);
  const key = drive.deviceKey;
  localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), expires: Date.now() - 1 }));
  assert.equal(new Drive().restoreAuthorization('client'), false);
  drive.disconnect();
  assert.equal(drive.remember, false);
  assert.equal(localStorage.getItem(key), null);
});

test('offline reload serves the app and versioned modules but never Drive requests', async () => {
  const worker = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const handlers = {};
  const scope = 'https://band.github.io/reenis/';
  const cached = new Map();
  const self = { registration: { scope }, addEventListener(name, handler) { handlers[name] = handler; } };
  const caches = {
    open: async () => ({ addAll: async requests => requests.forEach(req => cached.set(req.url, req.url)) }),
    match: async key => cached.get(key)
  };
  vm.runInNewContext(worker.replace('/* build */ null', '{"version":"1","files":["app.mjs?v=1"]}'),
    { self, URL, Request, AbortSignal, caches, fetch: async () => { throw Error('offline'); } });
  let installing;
  handlers.install({ waitUntil(promise) { installing = promise; } });
  await installing;
  function load(url, mode) {
    let result;
    handlers.fetch({ request: { url, mode, method: 'GET' }, respondWith(value) { result = value; } });
    return result;
  }
  assert.equal(await load(scope, 'navigate'), scope + 'index.html');
  assert.equal(await load(scope + 'folder/song', 'navigate'), scope + 'index.html');
  assert.equal(await load(scope + 'app.mjs?v=1'), scope + 'app.mjs?v=1');
  assert.equal(load('https://www.googleapis.com/drive/v3/files'), undefined);
  assert.equal(load(scope + 'app.mjs?v=2'), undefined);
});
