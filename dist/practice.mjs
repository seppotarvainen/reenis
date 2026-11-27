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

export function chartSections(rows) {
  const sections = [];
  let current;
  let position = 0;
  for (const [row, item] of rows.entries()) {
    if ('heading' in item) {
      current = { row, heading: item.heading, start: position, end: position };
      sections.push(current);
    } else {
      position += item.bars.length;
      if (current) current.end = position;
    }
  }
  return sections.filter(section => section.heading && section.end > section.start);
}
