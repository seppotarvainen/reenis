import { chartDraft, chartSource, updateBarLyrics, moveChartChord } from './chart-edit.mjs';
import { barMeters, beatAtPoint, chordBeatInBar, formatRepeatLyrics, meterBeats } from './chart.mjs';

export function quickChartSource(source, edit, value, meter = '4/4') {
  const rows = chartDraft(source);
  const bars = rows.flatMap(row => row.bars ?? []);
  const bar = bars[edit.bar];
  const meters = barMeters(rows, meter);
  const beatsFor = item => meterBeats(meters.get(item));
  if (edit.type === 'lyrics') {
    if (/[|\r\n]|\[[^\[\]]+\]/.test(value)) throw new Error('Pikamuokkauksessa voit vaihtaa tahdin sanat. Käytä Muokkaa-painiketta tahteihin ja osioihin.');
    if (formatRepeatLyrics(bar.text, bar.lyricVariants) === value) return source;
    updateBarLyrics(bar, value);
  } else {
    const chord = bar.chords[edit.chord];
    if (edit.type === 'chord') {
      const name = value.trim();
      if (!name || /[\[\]|]/.test(name)) throw new Error('Kirjoita sointu ilman hakasulkeita tai tahtiviivaa.');
      if (chord.name === name) return source;
      chord.name = name;
    } else {
      const destination = bars[edit.target];
      if (destination === bar && chord.beat === edit.beat) return source;
      for (const changed of destination === bar ? [bar] : [bar, destination]) {
        changed.chords.forEach((chord, index) => { chord.beat ??= chordBeatInBar(changed, chord, index, beatsFor(changed)); });
      }
      moveChartChord(bar, chord, destination, { beat: edit.beat }, beatsFor(bar), beatsFor(destination));
    }
  }
  return chartSource(rows, meter);
}

export function dragQuickChord(event, chord, frame, allowed, save) {
  if (!allowed() || event.button !== 0 || !event.isPrimary) return;
  const { pointerId, clientX, clientY } = event;
  const marker = document.createElement('span');
  marker.className = 'chord-drop-marker';
  let moved = false;
  let target;
  const move = next => {
    if (next.pointerId !== pointerId) return;
    if (!moved && Math.hypot(next.clientX - clientX, next.clientY - clientY) < 5) return;
    if (!moved) {
      moved = true;
      chord.setPointerCapture(pointerId);
    }
    const measure = document.elementFromPoint(next.clientX, next.clientY)?.closest('#sheet .measure');
    if (!measure || !allowed()) {
      marker.remove();
      target = null;
      return;
    }
    const beats = Number(measure.dataset.beats);
    const style = getComputedStyle(measure);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const left = measure.getBoundingClientRect().left + measure.clientLeft + paddingLeft;
    const width = Math.max(1, measure.clientWidth - paddingLeft - paddingRight);
    const beat = beatAtPoint({ left, width }, next.clientX, beats);
    target = { target: Number(measure.dataset.measure), beat };
    measure.append(marker);
    marker.style.left = (paddingLeft + width * (beat - 1) / beats) + 'px';
  };
  const finish = next => {
    if (next.pointerId !== pointerId) return;
    if (moved && next.type === 'pointerup') move(next);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    marker.remove();
    if (!moved) return;
    const suppress = click => click.stopPropagation();
    frame.addEventListener('click', suppress, { capture: true, once: true });
    setTimeout(() => frame.removeEventListener('click', suppress, true), 0);
    if (target && next.type === 'pointerup' && allowed()) save(target);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}
