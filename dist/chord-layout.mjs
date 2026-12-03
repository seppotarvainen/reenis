export function placeChords(chords, width, slots) {
  const positions = chords.map(chord => ({
    ...chord,
    left: Math.max(0, Math.min(chord.slot / slots * width, width - chord.width))
  })).sort((a, b) => a.left - b.left);
  const laneEnds = [];
  for (const chord of positions) {
    const available = laneEnds.findIndex(end => end <= chord.left);
    chord.lane = available < 0 ? laneEnds.length : available;
    laneEnds[chord.lane] = chord.left + chord.width + 4;
  }
  return positions;
}

export function fitChordTracks(root) {
  const tracks = [...root.querySelectorAll('[data-chord-slots]')].flatMap(track => {
    const width = track.clientWidth;
    if (!width) return [];
    return [{ width, slots: Number(track.dataset.chordSlots),
      chords: [...track.children].map(element => ({
        element, slot: Number(element.dataset.chordSlot), width: element.getBoundingClientRect().width
      })) }];
  });
  for (const { width, slots, chords } of tracks) {
    for (const { element, left, lane } of placeChords(chords, width, slots)) {
      element.style.marginInlineStart = left + 'px';
      element.style.gridRow = lane + 1;
    }
  }
}
