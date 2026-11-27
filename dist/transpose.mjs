const pitchPattern = '[A-H](?:[#♯]+|[b♭]+|𝄪|𝄫|x)?';
const chordPattern = new RegExp(
  '^([ \\t]*)(' + pitchPattern + ')(.*?)' +
  '(?:([ \\t]*/[ \\t]*)(' + pitchPattern + '))?([ \\t]*)$', 'u'
);
const chordQuality = /^(?:maj|min|dim|aug|sus|add|omit|no|alt|[MmΔ△°øº0-9()+.,#♯b♭−–/ \t-])*$/u;
const pitchClasses = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
const pitchNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const accidentals = { '#': 1, '♯': 1, b: -1, '♭': -1, '𝄪': 2, x: 2, '𝄫': -2 };
const chordTokens = /^[ \t]*(?:#|<!--)[^\r\n]*|\[([^\[\]\r\n]+)\]/gm;

function readChord(symbol) {
  const parts = chordPattern.exec(symbol);
  return parts && chordQuality.test(parts[3]) ? parts : null;
}

function transposePitch(pitch, shift, sourceFinnish, notation) {
  const [letter, ...signs] = pitch;
  const base = sourceFinnish && pitch === 'B' ? 10 : pitchClasses[letter];
  const note = signs.reduce((sum, sign) => sum + accidentals[sign], base + shift);
  const name = pitchNames[((note % 12) + 12) % 12];
  if (shift % 12 === 0 && (!/[BH]/.test(letter) || (name !== 'B' && name !== 'Bb'))) return pitch;
  if (name === 'B' && notation !== 'international') return 'H';
  if (name === 'Bb' && notation === 'finnish-b') return 'B';
  return name;
}

function hasFinnishNotes(chart) {
  for (const [, symbol] of chart.matchAll(chordTokens)) {
    const parts = symbol && readChord(symbol);
    if (parts && (parts[2].startsWith('H') || parts[5]?.startsWith('H'))) return true;
  }
  return false;
}

export function chordTransposer(chart, semitones, notation = 'auto', source = 'auto') {
  if (!Number.isInteger(semitones) ||
      (semitones % 12 === 0 && notation === 'auto' && source === 'auto')) return symbol => symbol;
  const sourceFinnish = source === 'finnish-b' || (source === 'auto' && hasFinnishNotes(chart));
  const output = notation === 'auto' ? (sourceFinnish ? 'finnish-bb' : 'international') : notation;
  return symbol => {
    const parts = symbol && readChord(symbol);
    if (!parts) return symbol;
    const [, before, root, quality, slash, bass, after] = parts;
    let next = before + transposePitch(root, semitones, sourceFinnish, output) + quality;
    if (bass) next += slash + transposePitch(bass, semitones, sourceFinnish, output);
    return next + after;
  };
}

export function transposeChart(chart, semitones, notation, source) {
  const transpose = chordTransposer(chart, semitones, notation, source);
  const examples = new Map();
  const result = chart.replace(chordTokens, (token, symbol) => {
    if (symbol === undefined) return token;
    const next = transpose(symbol);
    if (next === symbol) return token;
    if (examples.size < 5) examples.set(symbol, next);
    return '[' + next + ']';
  });
  return { chart: result, examples: [...examples] };
}
