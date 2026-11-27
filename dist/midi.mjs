const invalid = () => new Error('MIDI-tiedosto on virheellinen tai katkennut.');

export function readMidi(buffer) {
  if (buffer.byteLength > 4 * 1024 * 1024) throw new Error('MIDI-tiedoston enimmäiskoko on 4 Mt.');
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let cursor = 0;
  let limit = bytes.length;
  function need(size) {
    if (cursor + size > limit) throw invalid();
  }
  function byte() {
    need(1);
    return bytes[cursor++];
  }
  function integer(size) {
    need(size);
    const value = size === 2 ? view.getUint16(cursor) : view.getUint32(cursor);
    cursor += size;
    return value;
  }
  function variable() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const next = byte();
      value = value * 128 + (next & 127);
      if (next < 128) return value;
    }
    throw invalid();
  }
  function tag() {
    need(4);
    const value = String.fromCharCode(...bytes.subarray(cursor, cursor + 4));
    cursor += 4;
    return value;
  }

  if (tag() !== 'MThd') throw invalid();
  const headerSize = integer(4);
  if (headerSize < 6) throw invalid();
  need(headerSize);
  const format = integer(2);
  const tracks = integer(2);
  const division = integer(2);
  if (format > 1 || !division || (division & 0x8000)) {
    throw new Error('Nuottinäkymä tukee MIDI-muotoja 0 ja 1, joissa aika on jaettu neljäsosanuotin askeliin.');
  }
  if (!tracks || (format === 0 && tracks !== 1)) throw invalid();
  cursor += headerSize - 6;
  const notes = [];
  const tempos = [{ tick: 0, micros: 500000 }];
  for (let i = 0; i < tracks; i++) {
    const chunk = tag();
    const size = integer(4);
    need(size);
    const end = cursor + size;
    if (chunk !== 'MTrk') {
      cursor = end;
      i--;
      continue;
    }
    limit = end;
    let tick = 0;
    let running = 0;
    const held = new Map();
    while (cursor < limit) {
      tick += variable();
      let status = byte();
      if (status < 128) {
        cursor--;
        if (!running) throw invalid();
        status = running;
      }
      if (status === 255) {
        const type = byte();
        const count = variable();
        need(count);
        if (type === 81 && count === 3) {
          const micros = bytes[cursor] * 65536 + bytes[cursor + 1] * 256 + bytes[cursor + 2];
          if (micros > 0) tempos.push({ tick, micros });
        }
        cursor += count;
        if (type === 47) break;
        continue;
      }
      if (status === 240 || status === 247) {
        running = 0;
        const count = variable();
        need(count);
        cursor += count;
        continue;
      }
      if (status >= 240) throw invalid();
      running = status;
      const command = status & 240;
      const pitch = byte();
      const velocity = command === 192 || command === 208 ? 0 : byte();
      if (pitch >= 128 || velocity >= 128) throw invalid();
      if (command !== 128 && command !== 144) continue;
      const channel = status & 15;
      const key = channel * 128 + pitch;
      if (command === 144 && velocity) {
        const queue = held.get(key) ?? [];
        queue.push(tick);
        held.set(key, queue);
      } else {
        const at = held.get(key)?.shift();
        if (at !== undefined && tick > at) notes.push({ pitch, channel, at, end: tick });
      }
      if (notes.length > 24000) throw new Error('MIDI-tiedostossa on liian monta nuottia.');
    }
    limit = bytes.length;
    cursor = end;
  }

  tempos.sort((a, b) => a.tick - b.tick);
  let elapsed = 0;
  for (let i = 0; i < tempos.length; i++) {
    const previous = tempos[i - 1];
    const tempo = tempos[i];
    if (previous) elapsed += (tempo.tick - previous.tick) * previous.micros / division / 1e6;
    tempo.seconds = elapsed;
  }
  function seconds(tick) {
    let low = 0;
    let high = tempos.length;
    while (low + 1 < high) {
      const midpoint = (low + high) >>> 1;
      if (tempos[midpoint].tick <= tick) low = midpoint;
      else high = midpoint;
    }
    const tempo = tempos[low];
    return tempo.seconds + (tick - tempo.tick) * tempo.micros / division / 1e6;
  }
  return notes.sort((a, b) => a.at - b.at || a.pitch - b.pitch).map(note => ({
    pitch: note.pitch, channel: note.channel, at: seconds(note.at), end: seconds(note.end)
  }));
}

export function pianoMidi(events, bpm) {
  const division = 480;
  const micros = Math.round(60e6 / bpm);
  const timed = events.flatMap(({ at, length, pitch }) => [
    { tick: Math.round(at * division), data: [144, pitch, 72] },
    { tick: Math.round((at + length) * division), data: [128, pitch, 0] }
  ]).sort((a, b) => a.tick - b.tick || a.data[0] - b.data[0]);
  const bytes = [0, 255, 81, 3, micros >> 16 & 255, micros >> 8 & 255, micros & 255, 0, 192, 0];
  let position = 0;
  for (const { tick, data } of timed) {
    let delta = tick - position;
    const encoded = [delta & 127];
    while ((delta >>= 7)) encoded.unshift((delta & 127) | 128);
    bytes.push(...encoded, ...data);
    position = tick;
  }
  bytes.push(0, 255, 47, 0);
  const size = bytes.length;
  return Uint8Array.from([
    77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, division >> 8, division & 255,
    77, 84, 114, 107, size >>> 24, size >>> 16 & 255, size >>> 8 & 255, size & 255,
    ...bytes
  ]).buffer;
}
