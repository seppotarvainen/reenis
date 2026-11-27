function fitRow(row, width, steps, gap) {
  let end = 0;
  for (const item of row) {
    item.left = Math.max(end, item.step / steps * width);
    end = item.left + item.width + gap;
  }
  end = width;
  for (const item of [...row].reverse()) {
    item.left = Math.min(item.left, end - item.width);
    end = item.left - gap;
  }
}

function placeCells({ width, steps, items }) {
  if (width <= 0) return;
  const gap = 4;
  const rows = [[]];
  let used = 0;
  for (const item of items) {
    if (used && used + gap + item.width > width) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1).push(item);
    used += (used ? gap : 0) + item.width;
  }
  for (const [index, row] of rows.entries()) {
    fitRow(row, width, steps, gap);
    for (const { cell, left } of row) {
      cell.style.gridRow = index + 1;
      cell.style.marginInlineStart = left + 'px';
    }
  }
}

function fitTracks(tracks) {
  const entries = tracks.filter(track => track.clientWidth && track.dataset?.lyricSteps)
    .map(track => ({ track, cells: [...track.children].filter(cell => cell.dataset?.lyricStep !== undefined) }));
  for (const { cells } of entries) {
    for (const cell of cells) cell.style.marginInlineStart = '0px';
  }
  const measured = entries.map(({ track, cells }) => {
    const style = getComputedStyle(track);
    const width = track.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    return { width, steps: Number(track.dataset.lyricSteps),
      items: cells.map(cell => ({ cell, step: Number(cell.dataset.lyricStep),
        width: Math.min(width, cell.getBoundingClientRect().width) })) };
  });
  measured.forEach(placeCells);
}

export function fitLyricTrack(track) {
  fitTracks([track]);
}

export function fitLyricTracks(root) {
  fitTracks([...root.querySelectorAll('[data-lyric-steps]')]);
}
