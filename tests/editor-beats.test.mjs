import test from 'node:test';
import assert from 'node:assert/strict';
import { ChartEditor, chartDraft, chartSource, moveChartChord, moveLyricPieces } from '../dist/chart-edit.mjs';

test('editor targets the beat grid regardless of text length or timing', () => {
  const box = { track: { getBoundingClientRect: () => ({ left: 10, width: 400 }) } };
  const editor = Object.create(ChartEditor.prototype);
  editor.meters = new Map();
  editor.defaultMeter = '4/4';
  for (const bar of [{text:''}, {text:'Moi'}, {text:'Paljon pidempi teksti', lyricTiming:[{at:0,beat:2}]}]) {
    assert.deepEqual(editor.chordTarget(bar, box, 235), {at:0, beat:3.25, x:235});
    editor.meters.set(bar, '3/4');
    assert.equal(editor.chordTarget(bar, box, 210).beat, 2.5);
    assert.equal(editor.chordTarget(bar, box, 410).beat, 3.75);
  }
});

test('moving lyrics and chords independently survives saving across meter changes', () => {
  const rows = chartDraft('| [Dm]Moi [A]taas | {3/4} [G]Ilta saapuu |');
  const [a,b] = rows[0].bars;
  moveChartChord(a, a.chords[0], b, {beat:3.75}, 4, 3);
  assert.ok(moveLyricPieces(b, 1, 2.25, 3));
  const [first, second] = chartDraft(chartSource(rows))[0].bars;
  assert.equal(first.chords[0].beat, 3);
  assert.equal(second.text,'Ilta saapuu');
  assert.deepEqual(second.lyricTiming,[{at:5,beat:2.25}]);
  assert.deepEqual(second.chords.map(c=>[c.name,c.beat]),[['G',1],['Dm',3.75]]);
});
