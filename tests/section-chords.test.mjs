import assert from 'node:assert/strict';
import test from 'node:test';
import { chartDraft } from '../dist/chart-edit.mjs';
import { cycleChords, synchronizeSectionChords } from '../dist/section-links.mjs';

const makeDraft = bars => chartDraft(
  '# A\n<!-- reenis:tag "A" -->\n| [Dm] | [A] | [C] | [G] |\n' +
  '# A uudelleen\n<!-- reenis:tag "A" -->\n| ' +
  Array.from({ length: bars }, (_, index) => '[F]Sana ' + (index + 1)).join(' | ') + ' |'
);

test('updates the entire selected section, including a partial last cycle', () => {
  const progression = ['Dm', 'A', 'C', 'G', 'Dm', 'A', 'C', 'G'];
  for (const bars of [3, 7, 8]) {
    const rows = makeDraft(bars);
    assert.equal(synchronizeSectionChords(rows, rows[0], 4, rows[2]), 1);
    assert.deepEqual(rows[3].bars.map(bar => bar.chords[0].name), progression.slice(0, bars));
    assert.deepEqual(rows[3].bars.map(bar => bar.text), Array.from({ length: bars }, (_, i) => 'Sana ' + (i + 1)));
    if (bars > 4) assert.notEqual(rows[3].bars[0].chords, rows[3].bars[4].chords);
  }
});

test('updating other sections still copies only the matching measures', () => {
  const rows = makeDraft(7);
  assert.equal(synchronizeSectionChords(rows, rows[0], 4), 1);
  assert.deepEqual(rows[3].bars.map(bar => bar.chords[0].name), ['Dm', 'A', 'C', 'G', 'F', 'F', 'F']);
});

test('cycles explicitly selected, overlapping ranges without changing lyrics or chord beats', () => {
  const bars = [
    { text: '', chords: [{ name: 'Dm', beat: 3 }] },
    { text: 'Sana', chords: [{ name: 'A', beat: 2 }], lyricTiming: [{ at: 0, beat: 1 }] },
    { text: 'Toinen', chords: [] },
    { text: 'Kolmas', chords: [] }
  ];
  cycleChords(bars.slice(0, 2), bars.slice(1), 4);
  assert.deepEqual(bars.map(bar => [bar.chords[0].name, bar.chords[0].beat]),
    [['Dm', 3], ['Dm', 3], ['A', 2], ['Dm', 3]]);
  assert.equal(bars[1].text, 'Sana');
  assert.deepEqual(bars[1].lyricTiming, [{ at: 0, beat: 1 }]);
});
