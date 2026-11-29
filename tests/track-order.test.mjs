import assert from 'node:assert/strict';
import test from 'node:test';
import { Player } from '../dist/audio.mjs';
import { moveTrackOrder, trackSources } from '../dist/song-files.mjs';

test('preserves hidden tracks while reordering and appends files outside the saved order', () => {
  const audio = id => ({ id, name: id + '.wav', mimeType: 'audio/wav' });
  const files = ['a', 'b', 'c', 'd'].map(audio);
  const order = moveTrackOrder(['a', 'b', 'c'], ['c', 'a']);
  assert.deepEqual(order, ['c', 'b', 'a']);
  assert.deepEqual(trackSources(files, {}, order).map(({ file }) => file.id), ['c', 'b', 'a', 'd']);
  assert.deepEqual(trackSources(files, {}).map(({ file }) => file.id), ['a', 'b', 'c', 'd']);
});

test('keeps prepared audio buffers attached to the same tracks after reordering', () => {
  const first = { buffer: { duration: 2 } };
  const second = { buffer: { duration: 3 } };
  const slowedFirst = { duration: 4 };
  const slowedSecond = { duration: 6 };
  const player = new Player();
  player.use([first, second]);
  player.setRate(.5, [slowedFirst, slowedSecond]);
  player.reorderTracks([second, first]);
  assert.deepEqual(player.tracks, [second, first]);
  assert.deepEqual(player.playbackBuffers, [slowedSecond, slowedFirst]);
  assert.equal(player.rate, .5);
});
