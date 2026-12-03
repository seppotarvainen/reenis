import assert from 'node:assert/strict';
import test from 'node:test';
import { fitChordTracks, placeChords } from '../dist/chord-layout.mjs';

test('moves a wide late chord left and reserves a lane if it would overlap another', () => {
  const positions = placeChords([{ slot: 0, width: 40 }, { slot: 8, width: 85 },
    { slot: 15, width: 132 }], 400, 16);
  assert.deepEqual(positions.map(({ left, lane }) => [left, lane]), [[0, 0], [200, 0], [268, 1]]);
});

test('repositions the same complete chord after the track or its text changes size', () => {
  let textWidth = 45;
  const chord = {
    textContent: 'c ~ c#', dataset: { chordSlot: 15 }, style: {},
    getBoundingClientRect: () => ({ width: textWidth })
  };
  const track = { clientWidth: 400, dataset: { chordSlots: 16 }, children: [chord] };
  const root = { querySelectorAll: () => [track] };
  fitChordTracks(root);
  assert.equal(chord.style.marginInlineStart, '355px');
  track.clientWidth = 240;
  textWidth = 100;
  fitChordTracks(root);
  assert.equal(chord.style.marginInlineStart, '140px');
  assert.equal(chord.textContent, 'c ~ c#');
});
