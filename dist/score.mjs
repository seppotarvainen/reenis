import { meterBeats, parseChart, timedBarGroups } from './chart.mjs';
import { fitLyricTracks } from './lyric-layout.mjs';
import { chartTimeline } from './practice.mjs';

const bounds = [
  { top: 44, bottom: 76, degree: 37 },
  { top: 132, bottom: 164, degree: 25 }
];
const rhythms = [
  [4, 0, false], [3, 0, true], [2, 0, false], [1.5, 0, true],
  [1, 0, false], [.75, 1, true], [.5, 1, false], [.375, 2, true], [.25, 2, false], [.125, 3, false]
];
const degrees = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const sharp = new Set([1, 3, 6, 8, 10]);

export function scoreMeasures(notes, sheet, audioDuration, timeline = chartTimeline(parseChart(sheet.chart ?? '').rows, sheet)) {
  const quarter = 60 / sheet.bpm * sheet.unit / 4;
  const end = Math.max(audioDuration, notes.reduce((acc, note) => Math.max(acc, note.end), 0));
  const last = timeline.position(end - quarter / 1000).index;
  const count = Math.max(1, timeline.count, last + 1);
  if (count > 256) throw new Error('Nuottinäkymä tukee enintään 256 tahtia kerrallaan.');
  const measures = Array.from({ length: count }, (_, index) => Object.assign([], { meter: timeline.meterAt(index) }));
  const grid = quarter / 8;
  for (const note of notes) {
    const relative = note.at - sheet.offset;
    if (relative < -grid / 2) continue;
    const at = Math.max(0, Math.round(relative / grid) * grid);
    const { index, progress } = timeline.position(sheet.offset + at);
    if (!measures[index]) continue;
    const duration = (note.end - note.at) / quarter;
    const rhythm = rhythms.reduce((best, current) =>
      Math.abs(current[0] - duration) < Math.abs(best[0] - duration) ? current : best);
    measures[index].push({
      pitch: note.pitch, staff: note.pitch < 60 ? 1 : 0, rhythm, position: progress
    });
  }
  return measures;
}

const ns = 'http://www.w3.org/2000/svg';
function element(tag, attrs = {}, text) {
  const item = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
  if (text !== undefined) item.textContent = text;
  return item;
}

function line(parent, x1, y1, x2, y2, className = 'score-ink') {
  parent.append(element('line', { x1, y1, x2, y2, class: className }));
}

function staffHeader(svg, meter, width, first) {
  for (const staff of bounds) {
    for (let y = staff.top; y <= staff.bottom; y += 8) line(svg, 16, y, width - 8, y, 'score-staff');
  }
  line(svg, 16, bounds[0].top, 16, bounds[1].bottom, 'score-barline');
  svg.append(element('path', { d: 'M14 44 C0 49 14 89 3 104 C14 119 0 159 14 164', class: 'score-clef' }));
  svg.append(element('path', {
    d: 'M28 89 C41 96 41 84 38 72 L32 44 C30 35 32 24 38 20 C45 35 39 42 32 50 C23 60 22 70 29 74 C38 80 48 70 44 62 C40 54 30 57 29 65 C28 69 31 72 34 72',
    class: 'score-clef'
  }));
  svg.append(element('path', {
    d: 'M25 158 C40 151 43 141 39 134 C35 127 27 128 25 134 C23 139 28 142 31 139',
    class: 'score-clef'
  }));
  svg.append(element('circle', { cx: 26.5, cy: 136.5, r: 2.4, class: 'score-dot' }),
    element('circle', { cx: 45, cy: 132, r: 1.7, class: 'score-dot' }),
    element('circle', { cx: 45, cy: 140, r: 1.7, class: 'score-dot' }));
  if (first) {
    const parts = meter.split('/');
    for (const staff of bounds) {
      svg.append(element('text', { x: 59, y: staff.top + 12, class: 'score-meter' }, parts[0]),
        element('text', { x: 59, y: staff.top + 31, class: 'score-meter' }, parts[1]));
    }
  }
}

function noteY(note) {
  const { bottom, degree } = bounds[note.staff];
  return bottom - 4 * (Math.floor(note.pitch / 12) * 7 + degrees[note.pitch % 12] - degree);
}

function drawChord(group, notes, x, accidentals) {
  const [duration, flags, dotted] = notes[0].rhythm;
  const staff = bounds[notes[0].staff];
  const sorted = [...new Map(notes.map(note => [note.pitch, note])).values()].sort((a, b) => b.pitch - a.pitch);
  const layout = sorted.map(note => ({ note, y: noteY(note), x }));
  const up = (layout[0].y + layout.at(-1).y) / 2 >= (staff.top + staff.bottom) / 2;
  layout.forEach((item, index) => {
    if (index && item.y - layout[index - 1].y < 7 && layout[index - 1].x === x) item.x += up ? -7 : 7;
    for (let y = staff.bottom + 8; y <= item.y; y += 8) line(group, item.x - 8, y, item.x + 8, y);
    for (let y = staff.top - 8; y >= item.y; y -= 8) line(group, item.x - 8, y, item.x + 8, y);
    const pitch = item.note.pitch;
    const key = Math.floor(pitch / 12) * 7 + degrees[pitch % 12];
    const altered = sharp.has(pitch % 12);
    if (altered !== Boolean(accidentals.get(key))) {
      group.append(element('text', { x: item.x - 14, y: item.y + 4, class: 'score-accidental' }, altered ? '♯' : '♮'));
      accidentals.set(key, altered);
    }
    group.append(element('ellipse', {
      cx: item.x, cy: item.y, rx: duration >= 4 ? 6.3 : 5.3, ry: 3.4,
      transform: 'rotate(-17 ' + item.x + ' ' + item.y + ')',
      class: duration >= 2 ? 'score-note hollow' : 'score-note'
    }));
    if (dotted) {
      const dotY = (item.y - staff.top) % 8 === 0 ? item.y - 3 : item.y;
      group.append(element('circle', { cx: item.x + 10, cy: dotY, r: 1.6, class: 'score-dot' }));
    }
  });
  if (duration >= 4) return;
  const stemX = x + (up ? 4.8 : -4.8);
  const start = up ? layout.at(-1).y : layout[0].y;
  const stemEnd = up ? layout[0].y - 26 : layout.at(-1).y + 26;
  line(group, stemX, start, stemX, stemEnd);
  for (let i = 0; i < flags; i++) {
    const y = stemEnd + i * (up ? 5 : -5);
    const dir = up ? 1 : -1;
    group.append(element('path', {
      d: 'M' + stemX + ' ' + y + ' q2 ' + (7 * dir) + ' 7 ' + (10 * dir) + ' q5 ' + (5 * dir) + ' 2 ' + (10 * dir),
      class: 'score-flag'
    }));
  }
}

function measureCaption(bar, beats) {
  const caption = document.createElement('div');
  caption.className = 'score-caption';
  if (bar?.lyricTiming) {
    caption.classList.add('measure-lyric-beats');
    caption.dataset.lyricSteps = beats * 4;
    const groups = timedBarGroups(bar, beats);
    for (const group of groups) {
      const cell = document.createElement('div');
      cell.className = 'measure-lyric-beat';
      cell.dataset.lyricStep = group.step;
      const symbols = document.createElement('span');
      symbols.className = 'score-caption-chord';
      symbols.textContent = group.chords.map(chord => chord.name).join(' ');
      const lyric = document.createElement('span');
      lyric.textContent = group.text.trimEnd();
      cell.append(symbols, lyric);
      caption.append(cell);
    }
    return caption;
  }
  for (const { chord, text } of bar?.words ?? []) {
    const phrase = document.createElement('span');
    phrase.className = 'score-caption-word';
    const symbol = document.createElement('span');
    symbol.className = 'score-caption-chord';
    symbol.textContent = chord;
    const lyric = document.createElement('span');
    lyric.textContent = text;
    phrase.append(symbol, lyric);
    caption.append(phrase);
  }
  return caption;
}

export function renderNotation(root, measures, meter, perRow, onSeek, lyrics = [], repeatCues = []) {
  root.replaceChildren();
  const bars = [];
  const cell = 198;
  for (let row = 0; row < measures.length; row += perRow) {
    const slice = measures.slice(row, row + perRow);
    const margin = row === 0 ? 78 : 59;
    const width = margin + perRow * cell + 8;
    let top = 0;
    let bottom = 197;
    for (const note of slice.flat()) {
      const y = noteY(note);
      top = Math.min(top, y - 32);
      bottom = Math.max(bottom, y + 32);
    }
    const svg = element('svg', { viewBox: '0 ' + top + ' ' + width + ' ' + (bottom - top), class: 'score-system' });
    staffHeader(svg, measures[0]?.meter ?? meter, margin + slice.length * cell + 8, row === 0);
    const captions = lyrics.slice(row, row + perRow).some(bar => bar?.words.length)
      ? document.createElement('div') : null;
    if (captions) {
      captions.className = 'score-captions';
      captions.style.gridTemplateColumns = 'repeat(' + perRow + ', minmax(0, 1fr))';
      captions.style.marginInlineStart = (margin / width * 100) + '%';
      captions.style.marginInlineEnd = (8 / width * 100) + '%';
    }
    const system = document.createElement('div');
    system.append(svg);
    if (captions) system.append(captions);
    for (const [column, entries] of slice.entries()) {
      const index = row + column;
      const x = margin + column * cell;
      const currentMeter = entries.meter ?? meter;
      const meterChanged = index > 0 && currentMeter !== (measures[index - 1].meter ?? meter);
      const group = element('g', { class: 'score-bar', tabindex: 0, role: 'button', 'aria-label': 'Siirry tahtiin ' + (index + 1) });
      group.append(element('rect', { x, y: top + 14, width: cell, height: bottom - top - 27, rx: 6, class: 'score-highlight' }));
      group.append(element('text', { x: x + 7, y: 22, class: 'score-number' }, index + 1));
      if (meterChanged) group.append(element('text', { x: x + 38, y: 22, class: 'score-meter' }, currentMeter));
      if (repeatCues[index]) group.append(element('text', {
        x: x + cell - 8, y: 22, 'text-anchor': 'end', class: 'score-repeat'
      }, repeatCues[index]));
      for (const [staffIndex, staff] of bounds.entries()) {
        const notes = entries.filter(note => note.staff === staffIndex);
        const chords = new Map();
        for (const note of notes) {
          const key = note.position + ',' + note.rhythm[0];
          if (!chords.has(key)) chords.set(key, []);
          chords.get(key).push(note);
        }
        const accidentals = new Map();
        for (const notes of chords.values()) drawChord(group, notes, x + 20 + notes[0].position * (cell - 32), accidentals);
        if (!notes.length) group.append(element('rect', { x: x + cell / 2 - 6, y: staff.top + 8, width: 12, height: 4, class: 'score-dot' }));
      }
      line(group, x + cell, bounds[0].top, x + cell, bounds[1].bottom, 'score-barline');
      const cursor = element('line', { y1: top + 22, y2: bottom - 18, class: 'score-cursor', visibility: 'hidden' });
      group.append(cursor);
      group.onclick = () => onSeek(index);
      group.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSeek(index);
        }
      };
      svg.append(group);
      const caption = captions ? measureCaption(lyrics[index], meterBeats(currentMeter)) : null;
      if (caption) captions.append(caption);
      bars.push({ group, cursor, system, caption, left: x + 20, travel: cell - 32 });
    }
    root.append(system);
  }
  fitLyricTracks(root);
  return bars;
}
