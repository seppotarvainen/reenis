import assert from 'node:assert/strict';
import test from 'node:test';
import { chartDisplayRows, chartDisplayColumns, docsRtf, parseChart } from '../dist/chart.mjs';
import { readSongSettings, songSettings } from '../dist/song-files.mjs';

const chart = '# Intro\n<!-- reenis:repeat 2 -->\n| [Am] |\n| [G] | [C] |\n# Säkeistö\n| [F] |\n| [Dm] |';

test('wraps written measures at the selected width and starts every section on a fresh line', () => {
  const { rows } = parseChart(chart);
  const lines = width => chartDisplayRows(rows, width)
    .map(row => row.section?.heading ?? row.bars.map(({ bar }) => bar.index));
  assert.deepEqual(lines(null), ['Intro', [0], [1, 2], 'Säkeistö', [3], [4]]);
  assert.equal(chartDisplayColumns(rows, null), 2);
  assert.deepEqual(lines(1), ['Intro', [0], [1], [2], 'Säkeistö', [3], [4]]);
  assert.deepEqual(lines(2), ['Intro', [0, 1], [2], 'Säkeistö', [3, 4]]);
  assert.deepEqual(lines(4), ['Intro', [0, 1, 2], 'Säkeistö', [3, 4]]);
  assert.equal(chartDisplayRows(rows, 4)[1].bars[1].row, rows[2]);
});

test('loads a shared width with a safe default and uses it in Docs export', () => {
  const song = readSongSettings({ barsPerRow: 1 }, 'Biisi', chart);
  assert.equal(songSettings(song).barsPerRow, 1);
  assert.equal(readSongSettings({}, 'Biisi', chart).barsPerRow, null);
  assert.equal(readSongSettings({ barsPerRow: 3 }, 'Biisi', chart).barsPerRow, null);
  assert.equal(readSongSettings({ barsPerRow: 4 }, 'Biisi', chart).barsPerRow, 4);
  const exported = width => docsRtf({ ...song, barsPerRow: width });
  const chordLines = width => exported(width).match(/\\b\\keepn [^\n]*\|\\par/g).length;
  assert.equal(chordLines(1), 5);
  assert.equal(chordLines(null), 3);
  assert.equal(chordLines(4), 2);
  assert.match(exported(4), /Intro \\u215\?2/);
});
