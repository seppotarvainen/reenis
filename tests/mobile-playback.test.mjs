import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Player, resumePlayback } from '../dist/audio.mjs';

test('normal play requests playback routing before resuming the audio context', async t => {
  const session = { type: 'auto' };
  const old = Object.getOwnPropertyDescriptor(navigator, 'audioSession');
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
  t.after(() => {
    if (old) Object.defineProperty(navigator, 'audioSession', old);
    else delete navigator.audioSession;
  });
  const player = new Player();
  player.context({
    state: 'suspended', currentTime: 0,
    createGain: () => ({ gain: {}, connect() {} }),
    async resume() {
      assert.equal(session.type, 'playback');
      this.state = 'running';
    }
  });
  player.setSilentDuration(10);
  await player.start();
  assert.equal(player.playing, true);
  player.pause();
  Object.freeze(session);
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: Object.freeze({type:'auto'}) });
  let resumed = false;
  await resumePlayback({ async resume() { resumed = true; } });
  assert.equal(resumed, true);
});

test('a remaining interruption after resume is reported to the player', async () => {
  await assert.rejects(resumePlayback({ state: 'interrupted', async resume() {} }), /keskeytti/);
});

test('the mobile layout keeps import in the editor and uses distinct menu and view controls', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(html, /id="chart-edit-controls"[^>]*hidden>\s*<button [^>]+id="chart-import"/);
  assert.match(html, /id="mix"[^>]+aria-controls="mixer"/);
  assert.match(html, /id="menu"[^>]*>[\s\S]*?id="edit"/);
  assert.match(html, /id="library-more"/);
  assert.match(html, /id="rhythm"[\s\S]*?class="signal"[\s\S]*?class="wordmark"/);
});
