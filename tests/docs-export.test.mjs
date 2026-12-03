import assert from 'node:assert/strict';
import test from 'node:test';
import { docsHtml } from '../dist/chart.mjs';

const render = chart => docsHtml({ title: 'Biisi', chart, bpm: 120, meter: '4/4' });
const rows = html => Array.from(html.matchAll(/<pre[^>]*>([^]*?)<\/pre>/g),
  ([, content]) => content.split('\n'));
const plain = line => line.replace(/<\/?strong>/g, '');
const columns = line => [...plain(line).matchAll(/\|/g)].map(match => match.index);

test('keeps bars equal width across the whole section and wraps lyrics inside each bar', () => {
  const [first, second, last] = rows(render('# Kertsi\n| [Dm]Roland-mies, Helsingin yössä[Eb7][A] | ' +
    '[Dm]Roland-mies, tuolla on tähteitä vyössä[Eb7][A] |\n' +
    '<!-- reenis:timing [{"lyrics":[],"chords":[1,3,4]},{"lyrics":[],"chords":[1,3,4]}] -->\n' +
    '| [Dm]Alku | [A]Loppu |\n| [F]Päätös |'));
  assert.equal(first.length, 3);
  assert.ok(first[0].startsWith('<strong>'));
  assert.equal(first[1].split('|')[0].trim(), 'Roland-mies, Helsingin yössä');
  assert.equal(first[2].split('|')[0].trim(), '');
  assert.equal(first[2].split('|')[1].trim(), 'vyössä');
  for (const line of [...first, ...second]) {
    assert.deepEqual(columns(line), [33, 68]);
    assert.ok(plain(line).length <= 70);
  }
  assert.deepEqual(columns(last[0]), [33]);
});

test('keeps a late custom chord complete, and wraps a long word without dropping text', () => {
  const word = 'a'.repeat(90);
  const [row] = rows(render('| [Dm]' + word + ' | [F][c ~ c#] |\n' +
    '<!-- reenis:timing [null,{"chords":[1,4.75],"lyrics":[]}] -->'));
  assert.match(row[0], /c ~ c# \|<\/strong>$/);
  assert.equal(row.slice(1).map(line => line.split('|')[0].trim()).join(''), word);
  for (const line of row) assert.deepEqual(columns(line), [33, 68]);
});
