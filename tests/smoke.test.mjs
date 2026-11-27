import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { parseChart, barLyrics, timedBarGroups } from '../dist/chart.mjs';
import { quickChartSource } from '../dist/chart-quick.mjs';
import { findSongFiles, readReenisChart, reenisChartBlob } from '../dist/song-files.mjs';

test('chart import preserves measures, whole words and timed chords', () => {
  const chart = '# Säkeistö\n| [C]Kevät [G]saapuu | [Am] |\n' +
    '<!-- reenis:timing [{"lyrics":[{"at":0,"beat":1},{"at":2,"beat":2},{"at":6,"beat":3}],"chords":[1,3]},null] -->';
  const parsed = parseChart(chart);
  assert.equal(parsed.rows[0].heading, 'Säkeistö');
  assert.equal(parsed.count, 2);
  const first = parsed.rows[1].bars[0];
  assert.deepEqual(timedBarGroups(first, 4).map(group =>
    [group.step, group.text.trim(), group.chords.map(chord => chord.name)]),
  [[0, 'Kevät', ['C']], [8, 'saapuu', ['G']]]);
  const result = quickChartSource(chart, { type: 'move', bar: 0, chord: 1, target: 0, beat: 2.5 });
  const moved = parseChart(result).rows[1].bars[0];
  assert.equal(barLyrics(moved), 'Kevät saapuu');
  assert.equal(moved.words.find(word => word.chord === 'G').beat, 2.5);
});

test('native Drive sheet takes precedence and survives a round trip', async () => {
  const chart = '| [Am]alku | [F]loppu |';
  const names = ['sanat.txt', 'sanat.md', 'sheet.reenis.json'];
  const files = names.map(name => ({ name }));
  assert.equal(findSongFiles(files).lyricsFile.name, names[2]);
  assert.equal(findSongFiles(files.slice(0, 2)).lyricsFile.name, names[1]);
  assert.equal(findSongFiles(files.slice(0, 1)).lyricsFile.name, names[0]);
  const saved = await new Response(reenisChartBlob(chart)).json();
  assert.equal(readReenisChart(saved), chart);
});

test('direct paths load assets from the GitHub Pages project root', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const boot = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  const baseUrls = [];
  const location = new URL('https://band.github.io/reenis/drive-folder/gallia');
  const document = {
    createElement: tag => { assert.equal(tag, 'base'); return {}; },
    head: { append: base => baseUrls.push(base.href) }
  };
  vm.runInNewContext(boot, { location, document });
  assert.deepEqual(baseUrls, ['https://band.github.io/reenis/']);
  assert.match(html, /id="help-button"/);
  assert.match(html, /id="help-dialog"/);
});

test('Drive settings are supplied by the build outside the UI', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const dialog = html.match(/<dialog id="drive-dialog"[\s\S]*?<\/dialog>/)[0];
  assert.match(dialog, /id="authorize"/);
  assert.doesNotMatch(dialog, /name="(?:clientId|apiKey|projectNumber)"|id="settings"/);
  const app = readFileSync(new URL('../dist/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const config = googleConfig;/);
  assert.doesNotMatch(app, /readLocal\(['"]reenis\.google\.v1/);
});
