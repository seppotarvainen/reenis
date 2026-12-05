import { chordBeatInBar } from './chart.mjs';

export function sectionRanges(rows) {
  const sections = [];
  for (const [index, heading] of rows.entries()) {
    if (!('heading' in heading)) continue;
    if (sections.length) sections.at(-1).end = index;
    sections.push({ heading, index, end: rows.length });
  }
  return sections;
}

export function linkedSections(sections, heading) {
  if (!heading.link) return null;
  const members = sections.filter(section => section.heading.link?.id === heading.link.id);
  const originals = members.filter(section => section.heading.link.role === 'original');
  return members.length > 1 && originals.length === 1 ? { original: originals[0], members } : null;
}

export function sectionContent(rows, section) {
  return rows.slice(section.index + 1, section.end);
}

export function insertSection(rows, index, previous) {
  let heading = { heading: '' };
  let body = [{ bars: [{ text: '', chords: [] }] }];
  if (previous) {
    const sections = sectionRanges(rows);
    const source = sections.find(section => section.heading === previous && section.index < index);
    if (!source) return null;
    const group = linkedSections(sections, previous);
    const id = group?.original.heading.link.id ?? crypto.randomUUID();
    if (!group) previous.link = { id, role: 'original' };
    heading = { heading: previous.heading, tag: previous.tag, passes: previous.passes, link: { id, role: 'copy' } };
    body = structuredClone(sectionContent(rows, source));
  }
  rows.splice(index, 0, heading, ...body);
  return heading;
}

export function synchronizeSection(rows, heading, restore = false) {
  const sections = sectionRanges(rows);
  const group = linkedSections(sections, heading);
  if (!group || (restore && group.original.heading === heading)) return false;
  const source = restore ? group.original : group.members.find(section => section.heading === heading);
  const body = sectionContent(rows, source);
  for (const section of group.members.toReversed()) {
    if (restore ? section.heading !== heading : section === source) continue;
    section.heading.passes = source.heading.passes;
    rows.splice(section.index + 1, section.end - section.index - 1, ...structuredClone(body));
  }
  return true;
}

const tagKey = heading => (heading.tag ?? '').trim().normalize('NFC').toLocaleLowerCase('fi');

export function matchingSections(sections, heading) {
  const tag = tagKey(heading);
  const source = sections.find(section => section.heading === heading);
  if (!tag || !source || source.end <= source.index + 1) return [];
  return sections.filter(section => section !== source && section.end > section.index + 1 &&
    tagKey(section.heading) === tag);
}

export function synchronizeSectionChords(rows, heading, beats, target) {
  const sections = sectionRanges(rows);
  const source = sections.find(section => section.heading === heading);
  if (!source) return 0;
  const sourceBars = sectionContent(rows, source).flatMap(row => row.bars);
  if (!sourceBars.length) return 0;
  let updated = 0;
  for (const section of matchingSections(sections, heading)) {
    if (target && section.heading !== target) continue;
    const targetBars = sectionContent(rows, section).flatMap(row => row.bars);
    if (!targetBars.length) continue;
    cycleChords(sourceBars, target ? targetBars : targetBars.slice(0, sourceBars.length), beats);
    updated++;
  }
  return updated;
}

export function cycleChords(source, destination, beats) {
  if (!source.length) return;
  const beatsFor = typeof beats === 'function' ? beats : () => beats;
  const chords = source.map(bar => bar.chords.map((chord, index) => ({
    name: chord.name, at: 0, beat: chordBeatInBar(bar, chord, index, beatsFor(bar))
  })));
  destination.forEach((bar, index) => {
    bar.chords = chords[index % chords.length].map(chord => ({
      ...chord, beat: Math.min(beatsFor(bar) + .75, chord.beat)
    }));
  });
}
