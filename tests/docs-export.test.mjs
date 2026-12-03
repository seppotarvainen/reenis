import assert from 'node:assert/strict';
import test from 'node:test';
import { docsHtml } from '../dist/chart.mjs';

const render = chart => docsHtml({ title: 'Biisi', chart, bpm: 120, meter: '4/4' });
const rows = html => Array.from(html.matchAll(/<pre[^>]*><strong>([^\n]*)<\/strong>\n([^\n]*)<\/pre>/g),
  ([, chords, lyrics]) => [chords, lyrics]);

function assertAligned(pairs) {
  for (const [chords, lyrics] of pairs) {
    assert.ok([...chords].length <= 70);
    assert.ok([...lyrics].length <= 70);
    const barlines = line => Array.from(line.matchAll(/\|/g), match => match.index);
    assert.deepEqual(barlines(chords), barlines(lyrics));
  }
}

test('exports overlong rows as separate bold chord and lyric pairs at barlines', () => {
  const pairs = rows(render('# Kertsi\n| [Dm]Roland-mies, Helsingin yössä[Eb7][A] | ' +
    '[Dm]Roland-mies, tuolla on tähteitä vyössä[Eb7][A] |\n| [Dm]Alku | [A]Loppu |'));
  assert.equal(pairs.length, 3);
  assert.match(pairs[0][1], /Helsingin yössä/);
  assert.match(pairs[1][1], /tähteitä vyössä/);
  assert.equal((pairs[2][0].match(/\|/g) ?? []).length, 2);
  assertAligned(pairs);
});

test('wraps a very long single measure in pairs and marks its barline only at the end', () => {
  const text = 'Anna sanojen jatkua rauhassa vaikka ne eivät mahdu yhdelle riville tässä yhdessä pitkässä tahdissa';
  const pairs = rows(render('| [Dm]' + text + ' [A]loppuun |'));
  assert.equal(pairs.length, 2);
  assert.equal(pairs.map(([, lyric]) => lyric.replace(/\|$/, '').trim()).join(' '), text + ' loppuun');
  assert.doesNotMatch(pairs[0][0], /\|/);
  assert.match(pairs[1][0], /A.*\|/);
  assertAligned(pairs);
});
