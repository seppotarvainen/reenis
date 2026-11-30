export function loopRange(start, end, duration) {
  if (start === null && end === null) return null;
  const first = start ?? 0;
  const last = end ?? duration;
  return last - first >= .1 ? { start: first, end: last } : null;
}

export const trackIcons = {
  music: 'Nuotti', drums: 'Rummut', bass: 'Basso', piano: 'Koskettimet',
  guitar: 'Kitara', mic: 'Laulu', percussion: 'Lyömäsoitin', synth: 'Syntetisaattori'
};

export const trackColors = {
  mint: ['Minttu', '#a3e9c2'], peach: ['Persikka', '#ffc097'],
  pink: ['Pinkki', '#f7b3d1'], turquoise: ['Turkoosi', '#8ce6e0'],
  lilac: ['Liila', '#cdbcfa'], sky: ['Taivaansininen', '#a8cef9'],
  lemon: ['Sitruuna', '#f1df96'], lime: ['Limenvihreä', '#d0eaa0']
};

const instruments = [
  [/drum|rumm/i, 'drums', 'peach'],
  [/bass|basso/i, 'bass', 'mint'],
  [/key|piano/i, 'piano', 'turquoise'],
  [/guitar|kitara/i, 'guitar', 'lemon'],
  [/vocal|laulu|melodia/i, 'mic', 'pink'],
  [/perc|lyöm/i, 'percussion', 'lime'],
  [/synth|synt/i, 'synth', 'lilac']
];

export function trackAppearance(track, index) {
  const instrument = instruments.find(([pattern]) => pattern.test(track.name));
  const icon = Object.hasOwn(trackIcons, track.icon) ? track.icon : instrument?.[1] ?? 'music';
  const color = (Object.hasOwn(trackColors, track.color) ? trackColors[track.color] : trackColors[instrument?.[2]]) ??
    Object.values(trackColors)[index % Object.keys(trackColors).length];
  return { icon, color: color[1] };
}

export function chartColumns(rows) {
  const lengths = rows.filter(row => row.bars?.length).map(row => row.bars.length).sort((a, b) => a - b);
  if (!lengths.length) return 1;
  const typical = lengths[Math.floor((lengths.length - 1) / 2)];
  return Math.min(4, typical);
}

export function chartPosition(seconds, offset, duration) {
  if (seconds < offset) return { index: -1, progress: 0 };
  const position = (seconds - offset) / duration;
  const index = Math.floor(position + 1e-9);
  return { index, progress: Math.max(0, Math.min(position - index, 1)) };
}

export function beatPulse(elapsedInBar, bpm) {
  const beats = elapsedInBar * bpm / 60;
  const beat = Math.floor(beats + 1e-9);
  const phase = Math.max(0, beats - beat);
  return (1 - phase) ** 4.5 * (beat === 0 ? 1 : .66);
}

export function chartTimeline(rows) {
  let current = { row: -1, source: 0, length: 0, passes: 1 };
  const groups = [current];
  let written = 0;
  for (const [row, item] of rows.entries()) {
    if ('heading' in item) {
      current = { row, heading: item.heading, source: written, length: 0, passes: item.passes ?? 1 };
      groups.push(current);
    } else {
      current.length += item.bars.length;
      written += item.bars.length;
    }
  }
  const ranges = groups.filter(group => group.length > 0);
  const starts = [];
  const repeatEnds = new Map();
  let count = 0;
  for (const range of ranges) {
    range.start = count;
    for (let bar = 0; bar < range.length; bar++) starts.push(count + bar);
    count += range.length * range.passes;
    range.end = count;
    if (range.passes > 1) repeatEnds.set(range.source + range.length - 1, range);
  }
  const sections = new Map(ranges.filter(range => range.heading).map(range => [range.row, range]));
  return {
    count, sections, starts, repeatEnds,
    at(index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) return null;
      const range = ranges.find(section => index < section.end);
      const elapsed = index - range.start;
      const bar = elapsed % range.length;
      return {
        source: range.source + bar,
        cue: range.passes > 1 && bar === range.length - 1
          ? sectionRepeatCue(range, index)
          : null
      };
    }
  };
}

export function sectionRepeatCue(section, index) {
  const completed = index === null ? 0 : Math.max(0, Math.floor((index - section.start) / section.length));
  const remaining = section.passes - completed;
  return remaining > 1 ? ':|| ×' + remaining : '→';
}
