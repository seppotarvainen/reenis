export const defaults = { title: '', bpm: 112, meter: '4/4', unit: 4, offset: 0, barsPerRow: null, chart: '' };
export const normalizeBarsPerRow = value => [1, 2, 4].includes(value) ? value : null;
export const maxSectionPasses = 99;
export const sectionPasses = value => Number.isInteger(value) && value >= 2 && value <= maxSectionPasses ? value : 1;

export function readSheet(value) {
  if (!value || typeof value.title !== 'string' || typeof value.chart !== 'string') {
    throw new Error('Sanoitustiedoston sisältö on virheellinen.');
  }
  const sheet = { ...defaults, ...value };
  if (!/^([1-9]|[1-9][0-9])\/(1|2|4|8|16|32)$/.test(sheet.meter) ||
      !Number.isFinite(sheet.bpm) || sheet.bpm < 20 || sheet.bpm > 400 ||
      !Number.isFinite(sheet.unit) || sheet.unit <= 0 ||
      !Number.isFinite(sheet.offset) || sheet.offset < 0) {
    throw new Error('Tarkista tempo, tahtilaji ja aloitusaika.');
  }
  return { ...sheet, barsPerRow: normalizeBarsPerRow(sheet.barsPerRow) };
}

export function barLength({ bpm, meter, unit }) {
  const [count, denominator] = meter.split('/').map(Number);
  return 60 / bpm * count * unit / denominator;
}

export function parseChart(raw) {
  let count = 0;
  const rows = [];
  for (const input of raw.split(/\r?\n/)) {
    const line = input.trim();
    if (!line) continue;
    const repeat = /^<!-- reenis:repeat (\d+) -->$/.exec(line);
    if (repeat) {
      const previous = rows.at(-1);
      const passes = sectionPasses(Number(repeat[1]));
      if (previous && 'heading' in previous && passes > 1) previous.passes = passes;
      continue;
    }
    const link = /^<!-- reenis:section (original|copy):([A-Za-z0-9-]+) -->$/.exec(line);
    if (link) {
      const previous = rows.at(-1);
      if (previous && 'heading' in previous) previous.link = { role: link[1], id: link[2] };
      continue;
    }
    const tag = /^<!-- reenis:tag (".*") -->$/.exec(line);
    if (tag) {
      const previous = rows.at(-1);
      try {
        if (previous && 'heading' in previous) previous.tag = JSON.parse(tag[1]).trim();
      } catch { /* A malformed tag does not affect the section. */ }
      continue;
    }
    const timing = /^<!-- reenis:timing (\[.*\]) -->$/.exec(line);
    if (timing) {
      const previous = rows.at(-1);
      try {
        JSON.parse(timing[1]).forEach((value, index) => {
          const bar = previous?.bars?.[index];
          if (!bar || !Array.isArray(value?.lyrics) || !Array.isArray(value?.chords)) return;
          const text = barLyrics(bar);
          const anchors = value.lyrics.filter(anchor => Number.isInteger(anchor?.at) && anchor.at >= 0 &&
            anchor.at < text.length && validBeat(anchor.beat)).sort((a, b) => a.at - b.at);
          bar.lyricTiming = normalizeLyricTiming(text, anchors);
          let chordIndex = 0;
          for (const word of bar.words) {
            if (!word.chord) continue;
            const beat = value.chords[chordIndex++];
            if (validBeat(beat)) word.beat = beat;
          }
        });
      } catch { /* The words and chords are still usable without timing data. */ }
      continue;
    }
    if (line.startsWith('#')) {
      rows.push({ heading: line.slice(1).trim() });
      continue;
    }
    // Optional outer barlines frame the row. Interior empty bars count as rests.
    const bars = line === '|' ? [''] : line.replace(/^\|/, '').replace(/\|$/, '').split('|');
    rows.push({ bars: bars.map(raw => {
      const parts = raw.match(/\[[^\[\]\n]+\]|_|[^\[_]+|\[/g) ?? [];
      if (!parts.includes('_')) return { index: count++, words: parseWords(raw) };
      const groups = [''];
      for (const part of parts) {
        if (part === '_') groups.push('');
        else groups[groups.length - 1] += part;
      }
      const words = [];
      const lyricTiming = [];
      let length = 0;
      let lastCharacter = '';
      for (const [i, group] of groups.entries()) {
        const parsed = parseWords(group, false);
        const text = parsed.map(word => word.text).join('');
        if (text && length && lastCharacter !== '-') {
          words.push({ chord: '', text: ' ' });
          length++;
        }
        if (text) {
          lyricTiming.push({ at: length, beat: i + 1 });
          length += text.length;
          lastCharacter = text.at(-1);
        }
        for (const word of parsed) words.push(word.chord ? { ...word, beat: i + 1 } : word);
      }
      return { index: count++, lyricTiming, words };
    }) });
  }
  return { rows, count };
}

export function chartDisplayRows(rows, barsPerRow) {
  const columns = normalizeBarsPerRow(barsPerRow);
  const display = [];
  let line;
  for (const [index, row] of rows.entries()) {
    if ('heading' in row) {
      display.push({ section: row, index });
      line = null;
      continue;
    }
    if (!columns) line = null;
    for (const bar of row.bars) {
      if (!line || line.bars.length === columns) {
        line = { bars: [] };
        display.push(line);
      }
      line.bars.push({ bar, row });
    }
  }
  return display;
}

export function chartDisplayColumns(rows, barsPerRow) {
  return normalizeBarsPerRow(barsPerRow) ??
    rows.reduce((max, row) => Math.max(max, row.bars?.length ?? 0), 1);
}

function parseWords(raw, instrumentalSpacing = true) {
  // One optional padding space separates the measure content from each barline.
  const content = raw.replace(/^ +| +$/g, padding => padding.length % 4 === 1 ? padding.slice(1) : padding);
  const parts = content.match(/\[[^\[\]\n]+\]| +/g) ?? [];
  if (instrumentalSpacing && parts.join('') === content && parts.some(part => part.startsWith('[')) &&
      parts.some(part => part.startsWith(' ')) &&
      parts.every(part => part.startsWith('[') || part.length % 4 === 0)) {
    let spaces = 0;
    const words = [];
    for (const part of parts) {
      if (part.startsWith(' ')) spaces += part.length;
      else words.push({ chord: part.slice(1, -1), text: '', beat: 1 + spaces / 8 });
    }
    return words;
  }
  const words = [];
  let chord = '';
  for (const part of raw.trim().split(/(\[[^\[\]\n]+\])/)) {
    if (!part) continue;
    if (/^\[[^\[\]\n]+\]$/.test(part)) {
      if (chord) words.push({ chord, text: '' });
      chord = part.slice(1, -1);
      continue;
    }
    words.push({ chord, text: part });
    chord = '';
  }
  if (chord) words.push({ chord, text: '' });
  return words;
}

export function barLyrics(bar) {
  return bar.words.map(word => word.text).join('');
}

export function lyricPieces({ text, lyricTiming = [] }) {
  let index = 0;
  let beat = 1;
  let previousEnd = 0;
  return [...text.matchAll(/[^\s-]+-*|-+/gu)].map(match => {
    const at = match.index;
    let anchored = false;
    while (index < lyricTiming.length && lyricTiming[index].at <= at) {
      const anchor = lyricTiming[index++];
      if (anchor.at >= previousEnd) {
        beat = anchor.beat;
        anchored = true;
      }
    }
    previousEnd = at + match[0].length;
    return { text: match[0], at, joined: text[at - 1] === '-', beat, anchored };
  });
}

export function normalizeLyricTiming(text, lyricTiming) {
  return lyricPieces({ text, lyricTiming }).filter(piece => piece.anchored).map(({ at, beat }) => ({ at, beat }));
}

const validBeat = beat => Number.isFinite(beat) && beat >= 1 && Number.isInteger(beat * 4);
export const meterBeats = meter => Number(meter.split('/')[0]);

export function beatAtPoint(rect, x, beats, divisions = 2) {
  const step = Math.round((x - rect.left) / Math.max(1, rect.width) * beats * divisions);
  return 1 + Math.max(0, Math.min(beats * divisions - 1, step)) / divisions;
}

export function timedBarGroups(bar, beats) {
  const byBeat = new Map();
  const groupAt = beat => {
    const step = Math.min(beats * 4 - 1, (beat - 1) * 4);
    if (!byBeat.has(step)) byBeat.set(step, { step, text: '', chords: [] });
    return byBeat.get(step);
  };
  const text = barLyrics(bar);
  const anchors = normalizeLyricTiming(text, bar.lyricTiming);
  if (anchors[0]?.at !== 0) anchors.unshift({ at: 0, beat: 1 });
  for (const [index, anchor] of anchors.entries()) {
    groupAt(anchor.beat).text += text.slice(anchor.at, anchors[index + 1]?.at).trimStart();
  }
  let chordIndex = 0;
  for (const word of bar.words) {
    if (word.chord) groupAt(word.beat ?? 1).chords.push({ name: word.chord, index: chordIndex++ });
  }
  return [...byBeat.values()].sort((a, b) => a.step - b.step);
}

export function chordBeat(chord, index, count, beats) {
  const beat = chord.beat ?? (1 + Math.round(index * beats * 2 / count) / 2);
  return Math.max(1, Math.min(beats + .5, beat));
}

export function chordBeatInBar(bar, chord, index, beats) {
  if (chord.beat !== undefined) return Math.min(beats + .75, chord.beat);
  if (!bar.text.trim() || bar.lyricTiming?.length) {
    return chordBeat(chord, index, bar.chords.length, beats);
  }
  return Math.min(beats + .5, 1 + Math.round(chord.at / bar.text.length * beats * 2) / 2);
}

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

function layoutBar(bar, beats) {
  const { words } = bar;
  if (bar.lyricTiming) {
    let chords = '';
    let lyrics = '';
    for (const { step, text, chords: symbols } of timedBarGroups(bar, beats)) {
      const column = Math.max(step * 2, chords.length, lyrics.length);
      chords = chords.padEnd(column) + symbols.map(chord => chord.name).join(' ') + ' ';
      lyrics = lyrics.padEnd(column) + text;
    }
    const width = Math.max(beats * 8, chords.length, lyrics.length);
    return [chords.padEnd(width), lyrics.padEnd(width)];
  }
  if (words.some(word => word.beat !== undefined)) {
    let chords = '';
    let previous = 0;
    for (const [index, word] of words.entries()) {
      const column = (chordBeat(word, index, words.length, beats) - 1) * 8;
      chords += ' '.repeat(Math.max(chords ? 1 : 0, column - previous)) + word.chord;
      previous = chords.length;
    }
    return [chords.padEnd(beats * 8), ' '.repeat(Math.max(beats * 8, chords.length))];
  }
  let chords = '';
  let lyrics = '';
  for (const word of words) {
    const width = Math.max([...word.chord].length + 1, [...word.text].length);
    chords += word.chord + ' '.repeat(width - [...word.chord].length);
    lyrics += word.text + ' '.repeat(width - [...word.text].length);
  }
  return [chords || ' ', lyrics || ' '];
}

const docsLineWidth = 70;
const barline = ' |';

function splitWideBar(pair) {
  const rows = pair.map(text => [...text.trimEnd()]);
  const width = Math.max(1, ...rows.map(row => row.length));
  const limit = docsLineWidth - barline.length;
  const pieces = [];
  let start = 0;
  while (width - start > limit) {
    let end = start + limit;
    const cutsWord = (row, column) => /\S/.test(row[column - 1] ?? '') && /\S/.test(row[column] ?? '');
    while (end > start && rows.some(row => cutsWord(row, end))) end--;
    if (end === start) end = start + limit;
    pieces.push(rows.map(row => row.slice(start, end).join('').trimEnd()));
    start = end;
  }
  pieces.push(rows.map(row => {
    const text = row.slice(start).join('');
    return text + ' '.repeat(width - start - [...text].length) + barline;
  }));
  return pieces;
}

function docsLinePairs(bars, beats) {
  const lines = [];
  let line = null;
  for (const { bar } of bars) {
    const pieces = splitWideBar(layoutBar(bar, beats));
    const last = pieces.pop();
    if (line && (pieces.length || [...line[0]].length + 1 + [...last[0]].length > docsLineWidth)) {
      lines.push(line);
      line = null;
    }
    lines.push(...pieces);
    line = line ? line.map((text, index) => text + ' ' + last[index]) : last;
  }
  if (line) lines.push(line);
  return lines;
}

export function docsHtml(sheet) {
  const written = parseChart(sheet.chart).rows;
  const beats = meterBeats(sheet.meter);
  const rows = chartDisplayRows(written, sheet.barsPerRow).map(row => {
    if (row.section) {
      const { heading, passes } = row.section;
      const label = passes ? heading + ' ×' + passes : heading;
      return '<h2>' + escape(label) + '</h2>';
    }
    return docsLinePairs(row.bars, beats).map(([chords, lyrics]) =>
      '<pre style="font-family:Courier New,monospace;font-size:11pt"><strong>' + escape(chords) +
      '</strong>\n' + escape(lyrics) + '</pre>').join('');
  }).join('');
  return '<!doctype html><html lang="fi"><head><meta charset="UTF-8"></head><body><h1>' +
    escape(sheet.title) + '</h1><p>' + escape(sheet.bpm + ' BPM · ' + sheet.meter) + '</p>' + rows + '</body></html>';
}
