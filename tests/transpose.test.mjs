import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChart } from '../dist/chart.mjs';
import { transposeChart } from '../dist/transpose.mjs';

test('transposes roots and slash basses while preserving chord quality', () => {
  const source = '| [Gm/H] [Dm7(b5)/F♯] [C6/9] [Ebmaj7] [N.C.] |';
  const result = transposeChart(source, 1);
  assert.equal(result.chart, '| [Abm/C] [Ebm7(b5)/G] [C#6/9] [Emaj7] [N.C.] |');
  assert.deepEqual(result.examples[0], ['Gm/H', 'Abm/C']);
  assert.equal(transposeChart('| [C7/B] |', -1).chart, '| [B7/Bb] |');
  assert.equal(transposeChart('| [C7/B] |', -1, 'finnish-b').chart, '| [H7/B] |');
  assert.equal(transposeChart('| [C7/H] |', -1).chart, '| [H7/Bb] |');
  assert.equal(transposeChart(source, 0).chart, source);
});

test('personal spelling changes roots and basses without reinterpreting the source', () => {
  const finnish = '| [H/Bb] [Bm7/H] [Gb] |';
  assert.equal(transposeChart(finnish, 0, 'finnish-b').chart, '| [H/B] [Bm7/H] [Gb] |');
  assert.equal(transposeChart(finnish, 0, 'finnish-bb').chart, '| [H/Bb] [Bbm7/H] [Gb] |');
  assert.equal(transposeChart(finnish, 0, 'international').chart, '| [B/Bb] [Bbm7/B] [Gb] |');
  assert.equal(transposeChart('| [B/Bb] |', 0, 'finnish-b').chart, '| [H/B] |');
  assert.equal(transposeChart('| [Bm7] |', 0, 'auto', 'finnish-b').chart, '| [Bbm7] |');
});

test('preserves lyrics, section metadata and both kinds of beat placement', () => {
  const timing = '<!-- reenis:timing [{"lyrics":[{"at":0,"beat":1}],"chords":[1,3]}] -->';
  const source = '# Säkeistö [C]\r\n<!-- reenis:tag "Säkeistö [C]" -->\r\n' +
    '| [C]Sana [G/H]jatkuu |\r\n' + timing + '\r\n| [C]        [G] |';
  const result = transposeChart(source, 2).chart;
  assert.equal(result, source.replace('[C]Sana [G/H]', '[D]Sana [A/C#]').replace('[C]        [G]', '[D]        [A]'));
  const { rows } = parseChart(result);
  assert.equal(rows[0].tag, 'Säkeistö [C]');
  assert.deepEqual(rows[1].bars[0].lyricTiming, [{ at: 0, beat: 1 }]);
  assert.deepEqual(rows.slice(1).map(row => row.bars[0].words.map(word => [word.chord, word.beat])), [
    [['D', 1], ['A/C#', 3]], [['D', 1], ['A', 2]]
  ]);
});
