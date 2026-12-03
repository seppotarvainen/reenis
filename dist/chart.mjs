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

const docsLineWidth = 70;
const barline = ' | ';
const charCount = text => [...text].length;

function wrapMeasureText(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u)) {
    const characters = [...word];
    if (line && charCount(line) + 1 + characters.length <= width) {
      line += ' ' + word;
      continue;
    }
    if (line) lines.push(line);
    let offset = 0;
    for (; offset + width < characters.length; offset += width) {
      lines.push(characters.slice(offset, offset + width).join(''));
    }
    line = characters.slice(offset).join('');
  }
  return [...lines, line];
}

function docsMeasure(bar, width, beats) {
  const text = barLyrics(bar);
  const lyrics = wrapMeasureText(text, width);
  const chords = [];
  const symbols = bar.words.filter(word => word.chord);
  let offset = 0;
  let index = 0;
  for (const word of bar.words) {
    if (word.chord) {
      const beat = chordBeat(word, index++, symbols.length, beats);
      const position = word.beat !== undefined || bar.lyricTiming || !text.trim()
        ? Math.floor((beat - 1) / beats * width)
        : Math.floor(offset * Math.min(1, width / charCount(text)));
      for (const [part, symbol] of wrapMeasureText(word.chord, width).entries()) {
        const length = charCount(symbol);
        const left = part ? 0 : Math.min(position, width - length);
        const available = !part ? chords.findIndex(line => charCount(line) < left) : -1;
        const lane = available < 0 ? chords.length : available;
        const line = chords[lane] ?? '';
        chords[lane] = line + ' '.repeat(left - charCount(line)) + symbol;
      }
    }
    offset += charCount(word.text);
  }
  return { chords, lyrics };
}

function docsMeasureRow(bars, width, beats) {
  const measures = bars.map(({ bar }) => docsMeasure(bar, width, beats));
  const lines = kind => Array.from({
    length: Math.max(1, ...measures.map(measure => measure[kind].length))
  }, (_, index) => {
    const columns = measures.map(measure => {
      const text = measure[kind][index] ?? '';
      return text + ' '.repeat(width - charCount(text)) + barline;
    });
    return columns.join('').trimEnd();
  });
  return { chords: lines('chords'), lyrics: lines('lyrics') };
}

function rtfText(text) {
  return String(text).replace(/[\x00-\x1f\\{}\u0080-\uffff]/g, character => {
    if ('\\{}'.includes(character)) return '\\' + character;
    const code = character.charCodeAt(0);
    if (code < 32) return ' ';
    return '\\u' + (code > 32767 ? code - 65536 : code) + '?';
  });
}

export function docsRtf(sheet) {
  const columns = normalizeBarsPerRow(sheet.barsPerRow) ?? 2;
  const width = Math.floor(docsLineWidth / columns) - barline.length;
  const beats = meterBeats(sheet.meter);
  const paragraph = (text, format = '') =>
    '{\\pard\\plain\\f0\\fs22\\sb0\\sa0' + format + ' ' + rtfText(text) + '\\par}';
  const document = [
    '{\\rtf1\\ansi\\deff0\\uc1{\\fonttbl{\\f0\\fmodern\\fprq1 Courier New;}}',
    '\\paperw12240\\paperh15840\\margl1080\\margr1080',
    paragraph(sheet.title, '\\fs40\\b\\sa120\\keepn'),
    paragraph(sheet.bpm + ' BPM · ' + sheet.meter, '\\sa160\\keepn')
  ];
  let first = true;
  for (const item of chartDisplayRows(parseChart(sheet.chart).rows, columns)) {
    if (item.section) {
      const { heading, passes } = item.section;
      document.push(paragraph(passes ? heading + ' ×' + passes : heading, '\\fs30\\b\\sb160\\sa80\\keepn'));
      first = true;
      continue;
    }
    if (!first) document.push(paragraph('', '\\keepn'));
    first = false;
    const { chords, lyrics } = docsMeasureRow(item.bars, width, beats);
    for (const line of chords) document.push(paragraph(line, '\\b\\keepn'));
    lyrics.forEach((line, index) => {
      document.push(paragraph(line, index < lyrics.length - 1 ? '\\keepn' : ''));
    });
  }
  return document.join('\n') + '\n}';
}
