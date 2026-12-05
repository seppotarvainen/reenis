import assert from 'node:assert/strict';
import test from 'node:test';
import { barLyrics, barMeters, docsRtf, lyricsForPass, parseChart } from '../dist/chart.mjs';
import { chartDraft, chartSource, setBarMeter } from '../dist/chart-edit.mjs';
import { quickChartSource } from '../dist/chart-quick.mjs';
import { chartTimeline } from '../dist/practice.mjs';
import { scoreMeasures } from '../dist/score.mjs';

const chart = `# Kertosäe
<!-- reenis:repeat 3 -->
| [Dm]Alku | {3/4} @1: [G]Lyhyt tahti @2: Toinen @3: Kolmas |
# Loppu
| {4/4} [C]Takaisin neljään | {6/8} [F]Kahdeksasosat | [Am]Jatkuu |`;
const sheet = { title: 'Biisi', chart, bpm: 120, meter: '4/4', unit: 4, offset: .5 };

test('timing repeats the written meter sequence and lands precisely on each barline', () => {
  const { rows } = parseChart(chart);
  const timeline = chartTimeline(rows, sheet);
  assert.deepEqual(timeline.starts, [0, 1, 6, 7, 8]);
  assert.deepEqual(Array.from({ length: 10 }, (_, index) => timeline.timeAt(index)),
    [.5, 2.5, 4, 6, 7.5, 9.5, 11, 13, 14.5, 16]);
  assert.equal(timeline.sections.get(0).end, 6);
  assert.deepEqual(timeline.position(10.25), { index: 5, progress: .5 });
  assert.deepEqual(timeline.position(11), { index: 6, progress: 0 });
  assert.deepEqual(timeline.position(16.75), { index: 9, progress: .5 });
  assert.equal(timeline.at(5).pass, 3);
  assert.equal(timeline.meterAt(8), '6/8');
  assert.equal(barLyrics(lyricsForPass(rows[1].bars[1], timeline.at(5).pass)), 'Kolmas');
});

test('one-bar meter editing restores the inherited meter and preserves existing changes', () => {
  const rows = chartDraft('| [A] | {6/8} [B] | [C] | [D] | {4/4} [E] |');
  const [a, b, c, d, e] = rows[0].bars;
  setBarMeter(rows, a, '1/4', 'single', '4/4');
  assert.equal(b.meter, '6/8');
  setBarMeter(rows, c, '3/4', 'single', '4/4');
  assert.equal(e.meter, '4/4');
  assert.equal(d.meter, '6/8');
  assert.deepEqual([...barMeters(rows, '4/4').values()], ['1/4', '6/8', '3/4', '6/8', '4/4']);
  const saved = chartSource(rows);
  assert.deepEqual(chartDraft(saved), rows);
});

test('MIDI notes, editable text and exported measures use the same mixed-meter chart', () => {
  const measures = scoreMeasures([{ pitch: 60, at: 9.5, end: 9.75 }, { pitch: 67, at: 11, end: 11.5 }], sheet, 16);
  assert.equal(measures.length, 9);
  assert.equal(measures[5].meter, '3/4');
  assert.equal(measures[5][0].position, 0);
  assert.equal(measures[6].meter, '4/4');
  assert.equal(measures[6][0].pitch, 67);
  const edited = quickChartSource(chart, { type: 'lyrics', bar: 1 }, '@1: Lyhyt tahti @2: Toinen @3: Uusi');
  assert.match(edited, /\{3\/4\} @1: \[G\]Lyhyt tahti @2: Toinen @3: Uusi/);
  const exported = docsRtf({ ...sheet, chart: edited });
  assert.match(exported, /3\/4/);
  assert.match(exported, /3\.: Uusi/);
});

test('a time signature next to a spaced instrumental chord preserves its beat', () => {
  const rows = chartDraft('| {3/4}         [G]                 |');
  assert.equal(rows[0].bars[0].chords[0].beat, 2);
  assert.deepEqual(chartDraft(chartSource(rows)), rows);
});
