import { parseChart, chartDisplayRows, chartDisplayColumns, meterBeats, beatAtPoint, chordBeat, chordBeatInBar, lyricPieces, normalizeLyricTiming,
  maxSectionPasses, sectionPasses, parseRepeatLyrics, formatRepeatLyrics, validMeter, barMeters } from './chart.mjs';
import { fitLyricTrack } from './lyric-layout.mjs';
import { sectionRanges, linkedSections, sectionContent, insertSection, synchronizeSection,
  matchingSections, synchronizeSectionChords, cycleChords } from './section-links.mjs';

const blank = () => ({ text: '', chords: [] });

export function chartDraft(source) {
  return parseChart(source).rows.map(row => 'heading' in row ? { heading: row.heading,
    ...(row.tag ? { tag: row.tag } : {}), ...(row.link ? { link: row.link } : {}),
    ...(row.passes ? { passes: row.passes } : {}) } : {
    bars: row.bars.map(({ words, lyricTiming, lyricVariants, meter }) => {
      const bar = blank();
      if (meter) bar.meter = meter;
      if (lyricTiming) bar.lyricTiming = lyricTiming;
      if (lyricVariants) bar.lyricVariants = lyricVariants;
      for (const word of words) {
        if (word.chord) bar.chords.push({ name: word.chord, at: bar.text.length, ...(word.beat === undefined ? {} : { beat: word.beat }) });
        bar.text += word.text;
      }
      return bar;
    })
  });
}

export function chartSource(rows, meter = '4/4') {
  const sections = sectionRanges(rows);
  const meters = barMeters(rows, typeof meter === 'number' ? meter + '/4' : meter);
  return rows.map(row => {
    if ('heading' in row) {
      const group = linkedSections(sections, row);
      const metadata = group ? '\n<!-- reenis:section ' + row.link.role + ':' + row.link.id + ' -->' : '';
      const tag = row.tag?.trim();
      const passes = sectionPasses(row.passes);
      const repeat = passes > 1 ? '\n<!-- reenis:repeat ' + passes + ' -->' : '';
      return '# ' + row.heading.trim() + metadata + (tag ? '\n<!-- reenis:tag ' + JSON.stringify(tag) + ' -->' : '') + repeat;
    }
    const timing = [];
    const bars = row.bars.map((bar, index) => {
      const beats = meterBeats(meters.get(bar));
      const marker = bar.meter ? '{' + bar.meter + '} ' : '';
      const chords = [...bar.chords].sort((a, b) => a.at - b.at);
      const hasBeat = chords.some(chord => chord.beat !== undefined);
      const needsTiming = bar.lyricTiming || (hasBeat && (bar.text.trim() || bar.lyricVariants ||
        chords.some(chord => chord.beat !== undefined && !Number.isInteger(chord.beat * 2))));
      if (needsTiming) {
        timing[index] = { lyrics: normalizeLyricTiming(bar.text, bar.lyricTiming),
          chords: chords.map(chord => chord.beat ?? null) };
      } else if (hasBeat) {
        let previous = 0;
        let spaced = '';
        const positions = bar.chords.map((chord, index) => ({
          name: chord.name, spaces: (chordBeat(chord, index, bar.chords.length, beats) - 1) * 8
        })).sort((a, b) => a.spaces - b.spaces);
        for (const { name, spaces } of positions) {
          spaced += ' '.repeat(spaces - previous) + '[' + name + ']';
          previous = spaces;
        }
        return marker + spaced + ' '.repeat(beats * 8 - previous);
      }
      let result = '';
      let previous = 0;
      for (const chord of chords) {
        result += bar.text.slice(previous, chord.at) + '[' + chord.name + ']';
        previous = chord.at;
      }
      return marker + formatRepeatLyrics(result + bar.text.slice(previous), bar.lyricVariants);
    });
    // Outer barlines distinguish an empty edge measure from a separator.
    const line = bars.length === 1 && !bars[0].trim() ? '|' : '| ' + bars.join(' | ') + ' |';
    return line + (timing.length ? '\n<!-- reenis:timing ' + JSON.stringify(timing) + ' -->' : '');
  }).join('\n');
}

export function setBarMeter(rows, bar, meter, scope, defaultMeter) {
  const bars = rows.flatMap(row => row.bars ?? []);
  const index = bars.indexOf(bar);
  if (index < 0 || !validMeter(meter)) return;
  const next = bars[index + 1];
  if (scope === 'single' && next && !next.meter) {
    const inherited = barMeters(rows, defaultMeter).get(next);
    if (inherited !== meter) next.meter = inherited;
  }
  bar.meter = meter;
}

export function updateBarLyrics(bar, value) {
  const versions = parseRepeatLyrics(value);
  updateBarText(bar, versions?.text ?? value);
  if (versions && Object.keys(versions.variants).length) bar.lyricVariants = versions.variants;
  else delete bar.lyricVariants;
}

export function updateBarText(bar, value) {
  const old = bar.text;
  let first = 0;
  while (first < old.length && first < value.length && old[first] === value[first]) first++;
  let fromEnd = 0;
  while (fromEnd < old.length - first && fromEnd < value.length - first &&
         old[old.length - 1 - fromEnd] === value[value.length - 1 - fromEnd]) fromEnd++;
  const oldEnd = old.length - fromEnd;
  const newEnd = value.length - fromEnd;
  for (const anchor of [...bar.chords, ...(bar.lyricTiming ?? [])]) {
    if (anchor.at > first) anchor.at = anchor.at >= oldEnd ? anchor.at + newEnd - oldEnd : first;
  }
  if (bar.lyricTiming) {
    const timing = new Map();
    for (const anchor of bar.lyricTiming) {
      if (anchor.at < value.length && !timing.has(anchor.at)) timing.set(anchor.at, anchor);
    }
    bar.lyricTiming = [...timing.values()];
  }
  bar.text = value;
}

export function splitBar(bar, pipe) {
  const next = { text: bar.text.slice(pipe + 1), chords: [] };
  bar.chords = bar.chords.filter(chord => {
    if (chord.at <= pipe) return true;
    next.chords.push({ ...chord, at: chord.at - pipe - 1 });
    return false;
  });
  if (bar.lyricTiming) {
    next.lyricTiming = bar.lyricTiming.filter(anchor => anchor.at > pipe)
      .map(anchor => ({ ...anchor, at: anchor.at - pipe - 1 }));
    bar.lyricTiming = bar.lyricTiming.filter(anchor => anchor.at < pipe);
  }
  bar.text = bar.text.slice(0, pipe);
  return next;
}

function keepInstrumentalBeats(bar, beats) {
  if (bar.text.trim()) return;
  bar.chords.forEach((chord, index) => {
    chord.beat ??= chordBeat(chord, index, bar.chords.length, beats);
  });
}

export function moveChartChord(bar, chord, destination, { at = 0, beat }, beats, destinationBeats = beats) {
  keepInstrumentalBeats(bar, beats);
  if (destination !== bar) keepInstrumentalBeats(destination, destinationBeats);
  bar.chords.splice(bar.chords.indexOf(chord), 1);
  destination.chords.push({ name: chord.name, at, beat });
}

function lyricShift(pieces, index, requestedBeat, beats, selection) {
  const chosen = pieces.slice(selection.start, selection.end + 1).map(piece => piece.beat);
  return Math.max(1 - Math.min(...chosen), Math.min(beats + .75 - Math.max(...chosen), requestedBeat - pieces[index].beat));
}

export function moveLyricPieces(bar, index, requestedBeat, beats, selection = { start: index, end: index }) {
  const pieces = lyricPieces(bar);
  if (!pieces[index]) return false;
  const shift = lyricShift(pieces, index, requestedBeat, beats, selection);
  if (!shift) return false;
  bar.chords.forEach((chord, index) => { chord.beat ??= chordBeatInBar(bar, chord, index, beats); });
  let previousBeat = 1;
  bar.lyricTiming = pieces.flatMap(({ at, beat }, pieceIndex) => {
    if (pieceIndex >= selection.start && pieceIndex <= selection.end) beat += shift;
    const changed = previousBeat !== beat;
    previousBeat = beat;
    return changed ? [{ at, beat }] : [];
  });
  return true;
}

export class ChartEditor {
  constructor(root, chordDialog) {
    this.root = root;
    this.dialog = chordDialog;
    this.form = chordDialog.querySelector('form');
    this.chordInput = this.form.elements.chordName;
    this.form.onsubmit = event => {
      event.preventDefault();
      const name = this.chordInput.value.trim();
      if (!name || /[\[\]|]/.test(name)) {
        this.chordInput.setCustomValidity('Kirjoita sointu ilman hakasulkeita tai tahtiviivaa.');
        this.chordInput.reportValidity();
        return;
      }
      const { bar, chord, position } = this.selected;
      if (chord) chord.name = name;
      else {
        keepInstrumentalBeats(bar, this.beatsFor(bar));
        bar.chords.push({ name, ...position });
      }
      this.dialog.close();
      this.render();
      this.boxes.get(bar)?.input.focus();
    };
    this.chordInput.oninput = () => this.chordInput.setCustomValidity('');
    chordDialog.querySelector('[data-remove-chord]').onclick = () => {
      const { bar, chord } = this.selected;
      keepInstrumentalBeats(bar, this.beatsFor(bar));
      bar.chords.splice(bar.chords.indexOf(chord), 1);
      this.dialog.close();
      this.render();
      this.focusBar(bar);
    };
    chordDialog.querySelector('[data-cancel-chord]').onclick = () => chordDialog.close();
    new ResizeObserver(() => {
      if (!this.root.hidden) for (const [bar, box] of this.boxes) {
        fitLyricTrack(box.placement);
        this.layoutChords(bar, box);
      }
    }).observe(root);
    this.boxes = new Map();
    this.sectionControls = new Map();
    this.sectionPickers = [];
  }

  open(source, meter = '4/4', barsPerRow, draft) {
    this.lyricSelection = null;
    this.cycle = null;
    this.defaultMeter = meter;
    this.barsPerRow = barsPerRow;
    this.original = source;
    this.rows = chartDraft(source);
    if (!this.rows.some(row => row.bars?.length)) this.rows.push({ bars: [blank()] });
    this.initial = chartSource(this.rows, this.defaultMeter);
    if (draft) this.rows = draft;
  }

  get draftRows() {
    return this.rows.map(({ input, ...row }) => row);
  }

  get source() {
    if (this.rows.some(row => row.bars?.some(bar => bar.text.includes('|')))) {
      throw new Error('Paina välilyöntiä |-merkin jälkeen luodaksesi tahdin tai poista merkki.');
    }
    if (this.rows.some(row => row.bars?.some(bar =>
      Object.values(bar.lyricVariants ?? {}).some(text => text.includes('|'))))) {
      throw new Error('Poista tahtiviiva kertaussanoista. Jokaisella tahdilla on oma kenttä.');
    }
    const source = chartSource(this.rows, this.defaultMeter);
    return source === this.initial ? this.original : source;
  }

  control(label, className, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  setChordCycle(active) {
    this.cycle = active ? [] : null;
    this.render();
    this.root.querySelector('.edit-cycle-bar')?.focus();
  }

  renderChordCycle() {
    const active = this.cycle !== null;
    const steps = ['Valitse lähdealueen ensimmäinen tahti.', 'Valitse lähdealueen viimeinen tahti.',
      'Valitse kohdealueen ensimmäinen tahti.', 'Valitse kohdealueen viimeinen tahti.',
      'Käytä sointukiertoa valitulla kohdealueella.'];
    const chosen = this.cycle?.length ?? 0;
    document.getElementById('chart-cycle-panel').hidden = !active;
    document.getElementById('chart-cycle').setAttribute('aria-pressed', active);
    document.getElementById('chart-cycle').disabled = this.boxes.size === 0;
    document.getElementById('chart-cycle-note').textContent = active ? steps[chosen] : '';
    document.getElementById('chart-cycle-apply').disabled = chosen !== 4;
    if (!active) return;
    const inRange = (index, start, end = start) => index >= Math.min(start, end) && index <= Math.max(start, end);
    const [a, b, c, d] = this.cycle;
    for (const [index, box] of [...this.boxes.values()].entries()) {
      box.frame.classList.toggle('cycle-source', inRange(index, a, b));
      box.frame.classList.toggle('cycle-target', inRange(index, c, d));
    }
  }

  applyChordCycle() {
    if (this.cycle?.length !== 4) return;
    const bars = [...this.boxes.keys()];
    const [a, b, c, d] = this.cycle;
    const range = (start, end) => bars.slice(Math.min(start, end), Math.max(start, end) + 1);
    cycleChords(range(a, b), range(c, d), bar => this.beatsFor(bar));
    this.setChordCycle(false);
    document.getElementById('chart-cycle').focus();
    document.getElementById('chart-edit-status').textContent = 'Sointukierto kopioitu kohdealueelle.';
  }

  focusBar(bar, start = 0) {
    const box = this.boxes.get(bar);
    if (!box) return;
    box.placement.hidden = true;
    box.variants.hidden = true;
    box.input.hidden = false;
    box.input.focus();
    const offset = box.input.value.startsWith('@1: ') ? 4 : 0;
    box.input.setSelectionRange(start + offset, start + offset);
    this.layoutChords(bar, box);
    box.input.scrollIntoView({ block: 'nearest' });
  }

  beatsFor(bar) {
    return meterBeats(this.meters.get(bar) ?? this.defaultMeter);
  }

  editMeter(bar) {
    const dialog = document.getElementById('measure-meter-dialog');
    const form = dialog.querySelector('form');
    const { meter, scope } = form.elements;
    meter.value = this.meters.get(bar);
    meter.setCustomValidity('');
    scope.value = 'following';
    meter.oninput = () => meter.setCustomValidity('');
    form.onsubmit = event => {
      event.preventDefault();
      const value = meter.value.trim();
      if (!validMeter(value)) {
        meter.setCustomValidity('Anna tahtilaji muodossa 3/4 tai 6/8.');
        meter.reportValidity();
        return;
      }
      setBarMeter(this.rows, bar, value, scope.value, this.defaultMeter);
      dialog.close();
      this.render();
      this.focusBar(bar);
    };
    dialog.querySelector('[data-default-meter]').onclick = () => {
      meter.value = this.defaultMeter;
      meter.setCustomValidity('');
      meter.focus();
    };
    const remove = dialog.querySelector('[data-remove-meter]');
    remove.hidden = !bar.meter;
    remove.onclick = () => {
      delete bar.meter;
      dialog.close();
      this.render();
      this.focusBar(bar);
    };
    dialog.showModal();
  }

  render() {
    this.closeBarMenu?.();
    this.meters = barMeters(this.rows, this.defaultMeter);
    const scroll = this.root.scrollTop;
    this.root.replaceChildren();
    this.boxes.clear();
    this.root.style.setProperty('--chart-columns', chartDisplayColumns(this.rows, this.barsPerRow));
    let number = 0;
    this.sectionControls.clear();
    this.sectionPickers = [];
    const sections = sectionRanges(this.rows);
    for (const item of chartDisplayRows(this.rows, this.barsPerRow)) {
      if (item.section) {
        const { section: row, index } = item;
        const section = document.createElement('div');
        section.className = 'edit-section';
        section.inert = this.cycle !== null;
        section.append(this.sectionPicker(index, 'Lisää osio ennen'));
        const input = document.createElement('input');
        input.className = 'edit-heading';
        input.value = row.heading;
        input.placeholder = 'Osion nimi';
        input.setAttribute('aria-label', 'Osion nimi');
        input.oninput = () => {
          row.heading = input.value;
          this.refreshSectionActions();
          this.onChange?.();
        };
        input.onkeydown = event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          const next = this.rows[this.rows.indexOf(row) + 1]?.bars?.[0];
          if (next) this.focusBar(next);
        };
        const tag = document.createElement('input');
        tag.className = 'edit-heading edit-section-tag';
        tag.value = row.tag ?? '';
        tag.placeholder = 'Tunniste';
        tag.title = 'Osion tunniste, esimerkiksi A-osa tai Säkeistö';
        tag.maxLength = 80;
        tag.setAttribute('aria-label', 'Osion tunniste');
        tag.oninput = () => {
          row.tag = tag.value;
          this.refreshSectionActions();
          this.onChange?.();
        };
        const repeatLabel = document.createElement('label');
        repeatLabel.className = 'edit-repeat';
        const repeat = document.createElement('input');
        repeat.type = 'number';
        repeat.min = '1';
        repeat.max = String(maxSectionPasses);
        repeat.step = '1';
        repeat.value = String(sectionPasses(row.passes));
        repeat.title = 'Osion toistokerrat yhteensä';
        repeat.setAttribute('aria-label', 'Osion toistokerrat yhteensä');
        repeat.oninput = () => {
          if (repeat.value && repeat.validity.valid) {
            row.passes = repeat.valueAsNumber;
            this.refreshSectionActions();
            this.onChange?.();
          }
        };
        repeat.onchange = () => { repeat.value = String(sectionPasses(row.passes)); };
        repeatLabel.append(document.createTextNode('Kertaus'), repeat);
        const others = this.control('Päivitä muut', 'button small', () => this.updateTaggedChords(row, false));
        const current = this.control('Päivitä tämä', 'button small', () => this.updateTaggedChords(row, true));
        others.title = 'Kopioi tämän osion soinnut muihin saman tunnisteen osioihin';
        section.append(input, tag, repeatLabel, others, current);
        const group = linkedSections(sections, row);
        const controls = { others, current };
        if (group) {
          const apply = this.control('Päivitä koko osio kopioihin', 'button small', () => this.updateCopies(row));
          const restore = this.control('Palauta koko osio alkuperäisestä', 'button small', () => this.updateCopies(row, true));
          section.append(apply, restore);
          Object.assign(controls, { apply, restore });
        }
        const remove = this.control('Poista osio', 'button small edit-delete-section', () => this.removeSection(row));
        remove.setAttribute('aria-label', 'Poista tämä osio');
        section.append(remove);
        this.sectionControls.set(row, controls);
        this.root.append(section);
        row.input = input;
        continue;
      }

      const line = document.createElement('div');
      line.className = 'chart-line edit-line';
      for (const { bar, row } of item.bars) line.append(this.makeBar(row, bar, ++number));
      this.root.append(line);
    }
    const addSection = this.sectionPicker(this.rows.length, 'Lisää osio loppuun');
    addSection.inert = this.cycle !== null;
    this.root.append(addSection);
    this.refreshSectionActions();
    this.root.scrollTop = scroll;
    for (const [bar, box] of this.boxes) {
      this.layoutLyrics(bar, box);
      this.layoutChords(bar, box);
    }
    this.renderChordCycle();
    this.onChange?.();
  }

  sectionPicker(index, label) {
    const select = document.createElement('select');
    select.className = 'edit-section-picker';
    select.setAttribute('aria-label', label);
    const picker = { index, select, label, sources: [], options: null };
    this.sectionPickers.push(picker);
    select.onchange = () => {
      const value = select.value;
      if (!value) return;
      const section = insertSection(this.rows, index, value === 'new' ? null : picker.sources[Number(value)]);
      this.render();
      section?.input.focus();
    };
    return select;
  }

  refreshSectionActions() {
    const sections = sectionRanges(this.rows);
    const keys = new Map(sections.map(section => {
      const meter = this.meters.get(this.rows[section.index + 1]?.bars?.[0]) ?? this.defaultMeter;
      return [section.heading, sectionPasses(section.heading.passes) + '\n' +
        chartSource(sectionContent(this.rows, section), meter)];
    }));
    for (const picker of this.sectionPickers) {
      const seen = new Set();
      const sources = [];
      for (const { index, heading } of sections) {
        if (index >= picker.index) break;
        const key = keys.get(heading);
        if (seen.has(key)) continue;
        seen.add(key);
        sources.push(heading);
      }
      const options = ['Uusi osio', ...sources.map(row => 'Kopioi: ' + (row.heading || 'Nimetön osio'))];
      picker.sources = sources;
      if (picker.options?.length === options.length && options.every((label, i) => picker.options[i] === label)) continue;
      picker.options = options;
      const placeholder = document.createElement('option');
      placeholder.textContent = picker.label + '…';
      placeholder.value = '';
      placeholder.disabled = true;
      picker.select.replaceChildren(placeholder, ...options.map((label, i) => {
        const item = document.createElement('option');
        item.textContent = label;
        item.value = i ? String(i - 1) : 'new';
        return item;
      }));
      picker.select.value = '';
    }
    for (const [heading, { apply, restore, others, current }] of this.sectionControls) {
      const first = matchingSections(sections, heading)[0];
      others.hidden = current.hidden = !first;
      if (first) {
        const label = first.heading.heading.trim() || 'Nimetön osio';
        current.title = 'Kopioi tähän soinnut osiosta ' + label;
      }
      if (!apply) continue;
      const group = linkedSections(sections, heading);
      const content = keys.get(heading);
      apply.hidden = !group?.members.some(section => keys.get(section.heading) !== content);
      restore.hidden = !group || group.original.heading === heading || keys.get(group.original.heading) === content;
    }
  }

  updateCopies(heading, restore) {
    if (!synchronizeSection(this.rows, heading, restore)) return;
    this.render();
    heading.input.focus();
  }

  updateTaggedChords(heading, updateThis) {
    const source = updateThis ? matchingSections(sectionRanges(this.rows), heading)[0]?.heading : heading;
    if (!source) return;
    const count = synchronizeSectionChords(this.rows, source, bar => this.beatsFor(bar), updateThis ? heading : undefined);
    if (!count) return;
    this.render();
    this.sectionControls.get(heading)?.[updateThis ? 'current' : 'others'].focus();
    document.getElementById('chart-edit-status').textContent = updateThis
      ? 'Soinnut kopioitu tähän osiosta ' + (source.heading.trim() || 'Nimetön osio') + '.'
      : 'Soinnut kopioitu muihin osioihin (' + count + ').';
  }

  insertBar(row, index) {
    const bar = blank();
    row.bars.splice(index, 0, bar);
    this.render();
    this.focusBar(bar);
  }

  removeSection(heading) {
    const sections = sectionRanges(this.rows);
    const index = sections.findIndex(section => section.heading === heading);
    if (index < 0) return;
    const section = sections[index];
    const bars = sectionContent(this.rows, section).flatMap(row => row.bars);
    if (bars.some(bar => bar.text.trim() || bar.chords.length) &&
        !confirm('Poistetaanko osio ”' + (heading.heading.trim() || 'Nimetön osio') + '” tahteineen?')) return;
    const neighbour = sections[index + 1] ?? sections[index - 1];
    this.rows.splice(section.index, section.end - section.index);
    this.lyricSelection = null;
    this.render();
    if (neighbour) neighbour.heading.input.focus();
    else this.sectionPickers.at(-1)?.select.focus();
  }

  removeBar(row, bar) {
    const bars = [...this.boxes.keys()];
    const focused = bars[bars.indexOf(bar) + 1] ?? bars[bars.indexOf(bar) - 1];
    row.bars.splice(row.bars.indexOf(bar), 1);
    if (!row.bars.length) this.rows.splice(this.rows.indexOf(row), 1);
    this.render();
    if (focused) this.focusBar(focused);
    else this.sectionPickers.at(-1)?.select.focus();
  }

  makeBar(row, bar, number) {
    const frame = document.createElement('div');
    frame.className = 'edit-measure';
    const track = document.createElement('div');
    track.className = 'edit-chord-track';
    const input = document.createElement('textarea');
    input.rows = 1;
    input.value = formatRepeatLyrics(bar.text, bar.lyricVariants);
    input.title = 'Kertaussanat samassa tahdissa: @1: Ensimmäiset sanat @2: Toiset sanat';
    input.placeholder = 'Kirjoita sanat';
    input.setAttribute('aria-label', 'Tahdin ' + number + ' sanat');
    const mirror = document.createElement('div');
    mirror.className = 'edit-measure-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    const placement = document.createElement('div');
    placement.className = 'edit-lyric-placement';
    placement.dataset.lyricSteps = this.beatsFor(bar) * 4;
    const variants = document.createElement('div');
    variants.className = 'edit-bar-variants';
    const box = { frame, track, input, mirror, placement, variants };
    this.boxes.set(bar, box);
    input.oninput = () => {
      if (this.lyricSelection?.bar === bar) this.selectLyrics(null);
      const value = input.value.replace(/[\r\n]+/g, ' ');
      if (value !== input.value) input.value = value;
      updateBarLyrics(bar, value);
      if (value.startsWith('# ')) {
        const index = row.bars.indexOf(bar);
        const heading = { heading: value.slice(2) };
        const before = row.bars.slice(0, index);
        const after = row.bars.slice(index + 1);
        bar.text = '';
        delete bar.lyricTiming;
        for (const chord of bar.chords) chord.at = 0;
        this.rows.splice(this.rows.indexOf(row), 1, ...(before.length ? [{ bars: before }] : []),
          heading, { bars: [bar, ...after] });
        this.render();
        heading.input.focus();
        heading.input.setSelectionRange(heading.heading.length, heading.heading.length);
        return;
      }
      this.layoutChords(bar, box);
      this.refreshSectionActions();
      this.onChange?.();
    };
    input.onkeydown = event => {
      if (event.key === ' ' && !parseRepeatLyrics(input.value) && input.selectionStart === input.selectionEnd && bar.text[input.selectionStart - 1] === '|') {
        event.preventDefault();
        const next = splitBar(bar, input.selectionStart - 1);
        row.bars.splice(row.bars.indexOf(bar) + 1, 0, next);
        this.render();
        this.focusBar(next);
      } else if (event.key === 'Tab') {
        const bars = [...this.boxes.keys()];
        const next = bars[bars.indexOf(bar) + (event.shiftKey ? -1 : 1)];
        if (!next) return;
        event.preventDefault();
        this.focusBar(next);
      }
    };
    input.onblur = () => {
      input.value = formatRepeatLyrics(bar.text, bar.lyricVariants);
      this.layoutLyrics(bar, box);
      this.layoutChords(bar, box);
    };
    track.onclick = event => {
      if (event.target !== track) return;
      const { at, beat } = this.chordTarget(bar, box, event.clientX, event.clientY);
      this.editChord(bar, null, { at, beat });
    };
    const add = this.control('+', 'edit-add-chord', () => this.editChord(bar, null,
      bar.lyricTiming || !bar.text.trim() ? { at: 0, beat: 1 } : { at: Math.max(0, Math.min(bar.text.length, input.selectionStart - (input.value.startsWith('@1: ') ? 4 : 0))) }));
    add.title = 'Lisää sointu kohdistimen kohdalle';
    add.setAttribute('aria-label', add.title);
    const edge = document.createElement('div');
    edge.className = 'edit-barline';
    const menu = document.createElement('div');
    menu.className = 'edit-barline-menu';
    menu.hidden = true;
    const dismiss = event => {
      if (!edge.contains(event.target)) show(false);
    };
    const close = () => show(false);
    const show = visible => {
      if (visible === !menu.hidden) return;
      if (visible) this.closeBarMenu?.();
      menu.hidden = !visible;
      edge.classList.toggle('open', visible);
      toggle.setAttribute('aria-expanded', String(visible));
      if (visible) {
        this.closeBarMenu = close;
        document.addEventListener('pointerdown', dismiss, true);
      } else {
        if (this.closeBarMenu === close) this.closeBarMenu = null;
        document.removeEventListener('pointerdown', dismiss, true);
      }
    };
    const toggle = this.control('', 'edit-barline-toggle', event => {
      if (event.pointerType === 'mouse') show(true);
      else show(menu.hidden);
    });
    toggle.title = 'Tahtitoiminnot';
    toggle.setAttribute('aria-label', 'Tahdin ' + number + ' toiminnot');
    toggle.setAttribute('aria-expanded', 'false');
    menu.append(
      this.control('+ Ennen', 'button small', () => this.insertBar(row, row.bars.indexOf(bar))),
      this.control('+ Jälkeen', 'button small', () => this.insertBar(row, row.bars.indexOf(bar) + 1)),
      this.control('Tahtilaji…', 'button small', () => { close(); this.editMeter(bar); }),
      this.control('Poista tahti', 'button small edit-delete-bar', () => this.removeBar(row, bar))
    );
    edge.append(toggle, menu);
    edge.onpointerenter = event => { if (event.pointerType === 'mouse') show(true); };
    edge.onpointerleave = event => { if (event.pointerType === 'mouse') close(); };
    edge.onfocusout = event => { if (!edge.contains(event.relatedTarget)) close(); };
    edge.onkeydown = event => {
      if (event.key !== 'Escape' || menu.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      toggle.focus();
    };
    if (bar.meter) {
      const meter = this.control(bar.meter, 'edit-measure-meter', () => this.editMeter(bar));
      meter.setAttribute('aria-label', 'Tahdin ' + number + ' tahtilaji ' + bar.meter);
      frame.append(meter);
    }
    frame.append(track, input, mirror, add, edge, placement, variants);
    if (this.cycle !== null) {
      for (const child of frame.children) child.inert = true;
      const select = this.control(String(number), 'edit-cycle-bar', () => {
        if (this.cycle.length >= 4) return;
        this.cycle.push(number - 1);
        this.renderChordCycle();
        if (this.cycle.length === 4) document.getElementById('chart-cycle-apply').focus();
      });
      select.setAttribute('aria-label', 'Valitse tahti ' + number);
      frame.append(select);
    }
    return frame;
  }

  layoutLyrics(bar, box) {
    const pieces = lyricPieces(bar);
    box.placement.replaceChildren();
    const alternatives = Object.entries(bar.lyricVariants ?? {});
    const editing = (!pieces.length && !alternatives.length) || document.activeElement === box.input;
    box.placement.hidden = editing;
    box.input.hidden = !editing;
    box.variants.hidden = editing || !alternatives.length;
    box.variants.replaceChildren(...alternatives.map(([pass, words]) =>
      this.control('@' + pass + ': ' + words, 'edit-variant-text', () => {
        this.focusBar(bar, bar.text.length);
        const end = box.input.value.length;
        box.input.setSelectionRange(end, end);
      })));
    if (editing) return;
    const cells = new Map();
    const lastStep = this.beatsFor(bar) * 4 - 1;
    const stepOf = piece => Math.min(lastStep, (piece.beat - 1) * 4);
    const steps = [...new Set(pieces.map(stepOf))].sort((a, b) => a - b);
    for (const step of steps) {
      const cell = document.createElement('div');
      cell.className = 'edit-lyric-beat';
      cell.dataset.lyricStep = step;
      box.placement.append(cell);
      cells.set(step, cell);
    }
    box.placement.onclick = event => {
      if (!event.target.closest('button')) this.focusBar(bar, bar.text.length);
    };
    for (const [index, piece] of pieces.entries()) {
      const className = 'edit-lyric-piece' + (pieces[index + 1]?.joined ? ' joined' : '');
      const word = this.control(piece.text, className, event => {
        if (event.shiftKey) {
          const previous = this.lyricSelection;
          const anchor = previous?.bar === bar ? previous.anchor : index;
          this.selectLyrics({ bar, anchor, start: Math.min(anchor, index), end: Math.max(anchor, index) });
        } else {
          this.selectLyrics({ bar, anchor: index, start: index, end: index });
          this.focusBar(bar, bar.text.length);
        }
      });
      word.dataset.piece = index;
      word.title = 'Klikkaa muokataksesi, vedä siirtääksesi tätä sanaa tai tavua';
      word.setAttribute('aria-pressed', String(Boolean(this.selectedLyrics(bar, index))));
      word.onpointerdown = event => this.dragLyrics(event, bar, box, word, index);
      word.onkeydown = event => {
        if (event.key === 'Escape' && this.lyricSelection) {
          this.selectLyrics(null);
          return;
        }
        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const beat = piece.beat + (event.key === 'ArrowRight' ? .25 : -.25);
        if (this.placeLyrics(bar, box, index, beat, this.selectedLyrics(bar, index))) {
          box.placement.querySelector('[data-piece="' + index + '"]')?.focus();
        }
      };
      cells.get(stepOf(piece)).append(word);
    }
    fitLyricTrack(box.placement);
  }

  selectedLyrics(bar, index) {
    const selection = this.lyricSelection;
    if (selection?.bar === bar && index >= selection.start && index <= selection.end) return selection;
  }

  selectLyrics(selection) {
    const previous = this.lyricSelection;
    this.lyricSelection = selection;
    for (const bar of new Set([previous?.bar, selection?.bar])) {
      const placement = this.boxes.get(bar)?.placement;
      if (!placement) continue;
      for (const word of placement.querySelectorAll('[data-piece]')) {
        word.setAttribute('aria-pressed', String(Boolean(this.selectedLyrics(bar, Number(word.dataset.piece)))));
      }
    }
  }

  placeLyrics(bar, box, index, beat, selection) {
    if (!moveLyricPieces(bar, index, beat, this.beatsFor(bar), selection)) return false;
    box.input.value = bar.text;
    this.layoutLyrics(bar, box);
    this.layoutChords(bar, box);
    this.refreshSectionActions();
    this.onChange?.();
    return true;
  }

  dragLyrics(event, bar, box, word, index) {
    if (event.button !== 0 || !event.isPrimary || event.shiftKey) return;
    const { pointerId, clientX, clientY } = event;
    const selected = this.selectedLyrics(bar, index);
    const selection = selected ?? { start: index, end: index };
    const pieces = lyricPieces(bar);
    const marker = document.createElement('span');
    marker.className = 'chord-drop-marker lyric-drop-marker';
    let dragging = false;
    let beat;
    const move = pointer => {
      if (pointer.pointerId !== pointerId) return;
      if (!dragging && Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY) < 5) return;
      if (!dragging) {
        dragging = true;
        if (!selected) this.selectLyrics(null);
        word.setPointerCapture(pointerId);
      }
      const rect = box.placement.getBoundingClientRect();
      if (pointer.clientX < rect.left || pointer.clientX > rect.right ||
          pointer.clientY < rect.top || pointer.clientY > rect.bottom) {
        beat = undefined;
        marker.remove();
        return;
      }
      const beats = this.beatsFor(bar);
      const requested = beatAtPoint(rect, pointer.clientX, beats, 4);
      beat = pieces[index].beat + lyricShift(pieces, index, requested, beats, selection);
      box.placement.append(marker);
      marker.style.left = ((beat - 1) / beats * 100) + '%';
    };
    const finish = pointer => {
      if (pointer.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      marker.remove();
      if (!dragging) return;
      const suppress = next => next.stopPropagation();
      box.placement.addEventListener('click', suppress, { capture: true, once: true });
      setTimeout(() => box.placement.removeEventListener('click', suppress, true), 0);
      if (pointer.type === 'pointerup' && beat) this.placeLyrics(bar, box, index, beat, selection);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }

  layoutChords(bar, box) {
    const { track, input, mirror } = box;
    const beats = this.beatsFor(bar);
    track.replaceChildren();
    mirror.textContent = bar.text + '\u200b';
    if (!input.hidden && parseRepeatLyrics(input.value)) {
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 'px';
    } else input.style.height = mirror.offsetHeight + 'px';
    const range = document.createRange();
    const laneEnds = [];
    const width = track.clientWidth;
    const instrumental = !bar.text.trim();
    const timed = instrumental || bar.lyricTiming;
    if (timed) {
      const grid = document.createElement('div');
      grid.className = 'edit-beat-grid';
      grid.setAttribute('aria-hidden', 'true');
      for (let beat = 1; beat <= beats; beat++) {
        const label = document.createElement('span');
        label.textContent = String(beat);
        grid.append(label);
      }
      track.append(grid);
    }
    const positions = bar.chords.map((chord, index) => {
      const beat = instrumental || chord.beat !== undefined || bar.lyricTiming
        ? chordBeatInBar(bar, chord, index, beats) : undefined;
      const left = beat === undefined ? this.anchor(box, range, chord.at).left - mirror.getBoundingClientRect().left
        : width * (beat - 1) / beats;
      return { chord, beat, left };
    }).sort((a, b) => a.left - b.left);
    for (const { chord, beat, left } of positions) {
      const button = this.control(chord.name, 'edit-chord', () => this.editChord(bar, chord));
      button.title = chord.name + (beat === undefined ? '' : ' · Isku ' + beat.toLocaleString('fi')) +
        ' · Muokkaa painamalla tai siirrä vetämällä';
      track.append(button);
      const x = Math.max(0, Math.min(left, width - button.offsetWidth));
      const available = laneEnds.findIndex(end => end <= x);
      const lane = available === -1 ? laneEnds.length : available;
      laneEnds[lane] = x + button.offsetWidth + 4;
      button.style.left = x + 'px';
      button.style.top = (1 + lane * 20) + 'px';
      button.onpointerdown = event => this.startDrag(event, bar, chord, button);
    }
    track.style.height = (Math.max(25, laneEnds.length * 20 + 3) + (timed ? 13 : 0)) + 'px';
    mirror.style.top = (input.hidden ? box.placement.offsetTop : input.offsetTop) + 'px';
  }

  anchor(box, range, offset) {
    range.setStart(box.mirror.firstChild, offset);
    range.collapse(true);
    return range.getBoundingClientRect();
  }

  editChord(bar, chord, position) {
    this.selected = { bar, chord, position };
    this.chordInput.setCustomValidity('');
    this.chordInput.value = chord?.name ?? '';
    this.dialog.querySelector('[data-remove-chord]').hidden = !chord;
    this.dialog.showModal();
    this.chordInput.select();
  }

  caretTarget(box, x, y) {
    const range = document.createRange();
    const rect = box.mirror.getBoundingClientRect();
    const targetY = Math.min(rect.bottom - 1, Math.max(rect.top + 1, y));
    let best = Infinity;
    let target = { offset: 0, x: rect.left };
    for (let offset = 0; offset < box.mirror.textContent.length; offset++) {
      const anchor = this.anchor(box, range, offset);
      const vertical = Math.max(0, anchor.top - targetY, targetY - anchor.bottom);
      const distance = vertical * rect.width + Math.abs(anchor.left - x);
      if (distance < best) {
        best = distance;
        target = { offset, x: anchor.left };
      }
    }
    return target;
  }

  chordTarget(bar, box, x, y) {
    const timedLyrics = bar.lyricTiming;
    if (bar.text.trim() && !timedLyrics) {
      const target = this.caretTarget(box, x, y);
      return { at: target.offset, x: target.x };
    }
    const rect = box.track.getBoundingClientRect();
    const beats = this.beatsFor(bar);
    const beat = beatAtPoint(rect, x, beats);
    return { at: 0, beat, x: rect.left + rect.width * (beat - 1) / beats };
  }

  startDrag(event, bar, chord, button) {
    if (event.button !== 0 || !event.isPrimary) return;
    const start = { x: event.clientX, y: event.clientY };
    let moving = false;
    let target;
    const marker = document.createElement('span');
    marker.className = 'chord-drop-marker';
    const move = pointer => {
      if (pointer.pointerId !== event.pointerId) return;
      if (!moving && Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y) < 5) return;
      if (!moving) {
        moving = true;
        button.setPointerCapture(event.pointerId);
      }
      const frame = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('.edit-measure');
      const entry = [...this.boxes].find(([, box]) => box.frame === frame);
      if (!entry) {
        target = null;
        marker.remove();
        return;
      }
      const [dest, box] = entry;
      const rect = box.frame.getBoundingClientRect();
      const { x, ...position } = this.chordTarget(dest, box, pointer.clientX, pointer.clientY);
      target = { dest, position };
      box.frame.append(marker);
      marker.style.left = (x - rect.left) + 'px';
    };
    const finish = pointer => {
      if (pointer.pointerId !== event.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      marker.remove();
      if (!moving) return;
      button.onclick = event => event.preventDefault();
      if (pointer.type === 'pointerup' && target) {
        moveChartChord(bar, chord, target.dest, target.position, this.beatsFor(bar), this.beatsFor(target.dest));
      }
      this.render();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }
}
