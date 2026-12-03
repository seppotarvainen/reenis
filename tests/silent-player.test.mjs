import assert from 'node:assert/strict';
import test from 'node:test';
import { Player } from '../dist/audio.mjs';

test('advances, loops and changes speed without scheduling an audio buffer', async () => {
  const player = new Player();
  const context = {
    currentTime: 0,
    async resume() {},
    createGain: () => ({ gain: { value: 0 }, connect() {} })
  };
  player.context(context);
  player.setSilentDuration(8.5);
  player.setRate(.5, []);
  await player.start();
  context.currentTime = player.startedAt + 4;
  assert.equal(player.now(), 2);
  player.setLoop({ start: 2, end: 4 });
  context.currentTime = player.startedAt + 5;
  assert.equal(player.now(), 2.5);
  player.pause();
  player.setSilentDuration(2);
  assert.equal(player.now(), 2);
  assert.deepEqual(player.nodes, []);
});

test('keeps the recorded duration after a real track is loaded', () => {
  const player = new Player();
  player.setSilentDuration(8.5);
  player.use([{ buffer: { duration: 12 } }]);
  player.setSilentDuration(8.5);
  assert.equal(player.duration, 12);
});
