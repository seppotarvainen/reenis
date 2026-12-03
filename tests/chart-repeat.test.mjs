import assert from 'node:assert/strict';
import test from 'node:test';
import { docsRtf, parseChart } from '../dist/chart.mjs';
import { chartDraft, chartSource } from '../dist/chart-edit.mjs';
import { quickChartSource } from '../dist/chart-quick.mjs';
import { chartTimeline, sectionRepeatCue } from '../dist/practice.mjs';
import { insertSection, synchronizeSection } from '../dist/section-links.mjs';

const chart = '# Intro\n<!-- reenis:repeat 4 -->\n| [Am] | [G] |\n# Säkeistö\n| [F]Sana |';

test('a repeated section maps several passes onto the same written measures', () => {
  const written = parseChart(chart);
  assert.equal(written.count, 3);
  const timeline = chartTimeline(written.rows);
  assert.equal(timeline.count, 9);
  assert.deepEqual(timeline.starts, [0, 1, 8]);
  assert.deepEqual(Array.from({ length: timeline.count }, (_, index) => timeline.at(index).source),
    [0, 1, 0, 1, 0, 1, 0, 1, 2]);
  assert.deepEqual([1, 3, 5, 7, 8].map(index => timeline.at(index).cue),
    [':|| ×4', ':|| ×3', ':|| ×2', '→', null]);
  assert.equal(timeline.sections.get(0).end, 8);
  assert.equal(timeline.sections.get(2).start, 8);
  const intro = timeline.repeatEnds.get(1);
  assert.deepEqual([null, 0, 1, 2, 3, 4, 5, 6, 7, 8].map(index => sectionRepeatCue(intro, index)),
    [':|| ×4', ':|| ×4', ':|| ×4', ':|| ×3', ':|| ×3', ':|| ×2', ':|| ×2', '→', '→', '→']);
});

test('repeat metadata survives edits, copies and export', () => {
  const draft = chartDraft(chart);
  assert.equal(chartSource(draft), chart);
  const edited = quickChartSource(chart, { type: 'chord', bar: 2, chord: 0 }, 'Dm');
  assert.match(edited, /reenis:repeat 4/);
  assert.match(edited, /\[Dm\]Sana/);
  assert.match(docsRtf({ title: 'Biisi', bpm: 120, meter: '4/4', chart }), /Intro \\u215\?4/);
  const copy = insertSection(draft, draft.length, draft[0]);
  assert.equal(copy.passes, 4);
  draft[0].passes = 2;
  assert.equal(synchronizeSection(draft, draft[0]), true);
  assert.equal(copy.passes, 2);
});

test('an unnamed lead-in and a one-measure repeat preserve absolute time', () => {
  const { rows } = parseChart('| [F] |\n# Intro\n<!-- reenis:repeat 2 -->\n| [C] |');
  const timeline = chartTimeline(rows);
  assert.deepEqual(timeline.starts, [0, 1]);
  assert.equal(timeline.at(1).cue, ':|| ×2');
  assert.equal(timeline.at(2).cue, '→');
  assert.equal(timeline.at(3), null);
});
