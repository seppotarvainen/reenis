import assert from 'node:assert/strict';
import test from 'node:test';
import { demo } from '../dist/audio.mjs';
import { barLyrics, lyricsForPass, parseChart } from '../dist/chart.mjs';
import { chartDraft, chartSource } from '../dist/chart-edit.mjs';
import { chartTimeline } from '../dist/practice.mjs';

test('repeat lyrics attach to the same measures and survive a chart save', () => {
  const source = `# Kertosäe
<!-- reenis:repeat 3 -->
| [C]Alku | [G]Loppu |
@2: | | Toinen loppu |
@3: | Kolmas alku | Kolmas loppu |`;
  const saved = chartSource(chartDraft(source));
  assert.match(saved, /\| @1: \[G\]Loppu @2: Toinen loppu @3: Kolmas loppu \|/);
  const chart = parseChart(saved);
  assert.equal(chart.count, 2);
  const [first, second] = chart.rows[1].bars;
  assert.equal(barLyrics(lyricsForPass(first, 2)), 'Alku');
  assert.equal(barLyrics(lyricsForPass(second, 2)), 'Toinen loppu');
  assert.equal(barLyrics(lyricsForPass(first, 3)), 'Kolmas alku');
  assert.equal(barLyrics(lyricsForPass(second, 3)), 'Kolmas loppu');
  assert.equal(lyricsForPass(second, 2).words.find(word => word.chord).chord, 'G');
  assert.equal(barLyrics(second), 'Loppu');
});

test('the demo chorus repeats over twenty-four bars of audio', () => {
  const chart = parseChart(demo.chart);
  const timeline = chartTimeline(chart.rows);
  const last = chart.rows.at(-1).bars.at(-1);
  assert.equal(timeline.count, 24);
  assert.equal(timeline.at(15).source, timeline.at(19).source);
  assert.equal(barLyrics(lyricsForPass(last, timeline.at(15).pass)), 'tai laulaa sanoista');
  assert.equal(barLyrics(lyricsForPass(last, timeline.at(19).pass)), 'ja lopuksi kumarretaan');
  assert.equal(barLyrics(lyricsForPass(last, timeline.at(23).pass)), 'ja kiitos kaikille');
});

test('inline variants preserve chord positions and fall back to the first round', () => {
  const source = `# Kertosäe
<!-- reenis:repeat 3 -->
| [C]@1: Ensimmäinen [G]kierros @3: Kolmas kierros | Tavallinen tahti |
<!-- reenis:timing [{"lyrics":[],"chords":[1,3.5]}] -->`;
  const chart = parseChart(chartSource(chartDraft(source)));
  assert.equal(chart.count, 2);
  const [bar, plain] = chart.rows[1].bars;
  assert.equal(barLyrics(lyricsForPass(bar, 2)), 'Ensimmäinen kierros');
  assert.equal(barLyrics(lyricsForPass(bar, 3)), 'Kolmas kierros');
  assert.deepEqual(lyricsForPass(bar, 3).words.filter(word => word.chord).map(word => [word.chord, word.beat]),
    [['C', 1], ['G', 3.5]]);
  assert.equal(barLyrics(lyricsForPass(plain, 3)), 'Tavallinen tahti');
});
