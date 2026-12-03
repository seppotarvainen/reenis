import assert from 'node:assert/strict';
import test from 'node:test';
import { docsRtf } from '../dist/chart.mjs';
import { Drive } from '../dist/drive.mjs';

const render = (chart, barsPerRow) => docsRtf({ title: 'Biisi', chart, bpm: 120, meter: '4/4', barsPerRow });
const rows = rtf => Array.from(rtf.matchAll(/^\{\\pard\\plain\\f0\\fs22\\sb0\\sa0(\\b)?(?:\\keepn)? ([^\n]*?)\\par\}$/gm),
  ([, bold, text]) => ({ bold: Boolean(bold), text: text.replace(/\\u(-?\d+)\?/g, (_, code) => String.fromCharCode(Number(code))) }));
const columns = line => [...line.matchAll(/\|/g)].map(match => match.index);

test('defaults to two 35-character measures and honors four 17-character measures', () => {
  const chart = '# Säkeistö\n| [A]Yksi |\n| [B]Kaksi |\n| [C]Kolme |\n| [D]Neljä |';
  const standard = rows(render(chart));
  assert.equal(standard.filter(row => row.bold).length, 2);
  for (const { text } of standard.filter(row => row.text)) assert.deepEqual(columns(text), [33, 68]);
  const four = rows(render(chart, 4));
  assert.equal(four.filter(row => row.bold).length, 1);
  for (const { text } of four) assert.deepEqual(columns(text), [15, 32, 49, 66]);
});

test('uses fixed-pitch Courier, keeps overflow in its measure, and separates blocks by one blank line', () => {
  const rtf = render('# Kertsi\n| [Dm]Roland-mies, Helsingin yössä | [A]Roland-mies, tuolla on tähteitä vyössä |\n' +
    '| [Dm]Alku | [A]Loppu |');
  assert.match(rtf, /\\f0\\fmodern\\fprq1 Courier New;/);
  const lines = rows(rtf);
  assert.deepEqual(lines.map(line => line.bold), [true, false, false, false, true, false]);
  assert.equal(lines[1].text.split('|')[0].trim(), 'Roland-mies, Helsingin yössä');
  assert.equal(lines[2].text.split('|')[0].trim(), '');
  assert.equal(lines[2].text.split('|')[1].trim(), 'vyössä');
  assert.equal(lines[3].text, '');
  for (const { text } of lines.filter(line => line.text)) assert.deepEqual(columns(text), [33, 68]);
});

test('moves a late chord left to fit and wraps an overlong lyric without dropping text', () => {
  const word = 'a'.repeat(90);
  const [chords, ...lyrics] = rows(render('| [Dm]' + word + ' | [F][c ~ c#] |\n' +
    '<!-- reenis:timing [null,{"chords":[1,4.75],"lyrics":[]}] -->'));
  assert.match(chords.text, /c ~ c# \|$/);
  assert.equal(chords.text.indexOf('c ~ c#'), 61);
  assert.equal(lyrics.map(line => line.text.split('|')[0].trim()).join(''), word);
  for (const { text } of lyrics) assert.deepEqual(columns(text), [33, 68]);
});

test('uploads RTF for conversion into a Google Doc in the song folder', async () => {
  const drive = new Drive();
  drive.upload = async (meta, data) => {
    assert.equal(meta.mimeType, 'application/vnd.google-apps.document');
    assert.deepEqual(meta.parents, ['song-folder']);
    assert.equal(data.type, 'application/rtf');
    assert.match(await data.text(), /^\{\\rtf1/);
  };
  await drive.exportDocs('Biisi', 'song-folder', render('| [Dm]Sanat |'));
});
