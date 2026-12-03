import assert from 'node:assert/strict';
import test from 'node:test';
import { activeBandSession } from '../dist/ensemble.mjs';

test('discovers a live shared session while ignoring ended or stale sessions', async () => {
  const root = { id: 'root' };
  const now = Date.now();
  for (const [mode, age, expected] of [['ready', 500, true], ['pause', 500, true],
    ['ended', 500, false], ['ready', 60000, false]]) {
    const time = now - age;
    const session = { id: 'session', name: 'sessio.json', modifiedTime: new Date(time).toISOString() };
    const drive = {
      async get(id) { return id === root.id ? { ...root, appProperties: { reenisSessio: session.id } } : session; },
      async media() {
        return Response.json({ kind: 'reenis-yhteissoitto', version: 2, run: 'take-1', beacon: 1, sentAt: time,
          song: { id: 'song', title: 'Biisi', duration: 60 }, command: { mode, position: 0 } });
      }
    };
    assert.deepEqual(await activeBandSession(drive, root), expected ? { id: session.id, songId: 'song' } : null);
  }
});
