import { pianoMidi } from './midi.mjs';

// Request music playback on supported browsers, including iOS Safari.
// Optional Audio Session support must never prevent Web Audio playback.
export async function resumePlayback(context) {
  try {
    const session = globalThis.navigator?.audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch { /* Continue with the browser's default audio routing. */ }
  await context.resume();
  if (context.state && context.state !== 'running') {
    throw new Error('Selain keskeytti äänen. Paina Toista uudelleen.');
  }
}

export class Player {
  constructor() {
    this.position = 0;
    this.playing = false;
    this.tracks = [];
    this.duration = 0;
    this.volume = .85;
    this.nodes = [];
    this.rate = 1;
    this.playbackBuffers = [];
    this.loop = null;
    this.countIn = null;
    this.countBetween = false;
    this.clicks = new Set();
  }

  context(existing) {
    if (!this.ctx) {
      this.ctx = existing ?? new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  use(tracks) {
    this.stopNodes();
    this.playing = false;
    this.position = 0;
    this.tracks = tracks;
    this.rate = 1;
    this.loop = null;
    this.playbackBuffers = tracks.map(track => track.buffer);
    this.duration = tracks.reduce((max, track) => Math.max(max, track.buffer.duration), 0);
  }

  setSilentDuration(duration) {
    if (this.tracks.length) return;
    this.duration = duration;
    if (!this.playing) this.position = Math.min(this.position, duration);
  }

  reorderTracks(tracks) {
    const buffers = new Map(this.tracks.map((track, index) => [track, this.playbackBuffers[index]]));
    this.tracks = tracks;
    this.playbackBuffers = tracks.map(track => buffers.get(track));
  }

  setMaster(value) {
    this.volume = value;
    if (this.ctx) this.master.gain.setTargetAtTime(value, this.ctx.currentTime, .012);
  }

  now() {
    if (!this.playing) return this.position;
    const time = this.ctx.currentTime;
    if (this.repeat && time >= this.repeat.first) {
      const elapsed = (time - this.repeat.first) % this.repeat.cycle;
      return this.loop.start + Math.max(0, elapsed - this.repeat.gap) * this.rate;
    }
    const elapsed = Math.max(0, time - this.startedAt) * this.rate;
    const position = this.position + elapsed;
    if (this.loop && position >= this.loop.end) {
      const { start, end } = this.loop;
      return start + (position - end) % (end - start);
    }
    return Math.min(this.duration, position);
  }

  async start(withCount = false, startAt) {
    if (!this.duration || this.playing) return;
    const context = this.context();
    await resumePlayback(context);
    if (this.playing || !this.duration) return;
    if (this.loop && (this.position < this.loop.start || this.position >= this.loop.end)) {
      this.position = this.loop.start;
    } else if (this.position >= this.duration) {
      this.position = 0;
    }
    this.schedule(withCount, startAt);
  }

  configureCountIn(settings, between) {
    const position = this.now();
    const repeatChanged = this.loop && Boolean(this.repeat) !== Boolean(settings && between);
    const restart = this.playing && (repeatChanged || (!settings && this.countBeat()));
    this.countIn = settings;
    this.countBetween = between;
    if (restart) this.seek(position);
  }

  countBeat() {
    if (!this.playing) return null;
    const time = this.ctx.currentTime;
    if (this.leadingCount && time < this.startedAt) {
      return this.beatInCount(Math.max(0, time - this.leadingCount.start), this.leadingCount.settings);
    }
    if (this.repeat && time >= this.repeat.first) {
      const elapsed = (time - this.repeat.first) % this.repeat.cycle;
      if (elapsed < this.repeat.gap) return this.beatInCount(elapsed, this.repeat.settings);
    }
    return null;
  }

  beatInCount(elapsed, { interval, beats }) {
    return { current: Math.min(beats, Math.floor(elapsed * this.rate / interval + 1e-9) + 1), total: beats };
  }

  follow(command, startAt) {
    this.pause();
    this.position = command.position;
    this.loop = command.loop;
    this.countIn = command.count;
    this.countBetween = command.between;
    this.schedule(command.initial, startAt, true);
  }

  schedule(withCount = false, startAt, following = false) {
    this.playing = true;
    this.following = following;
    const start = following ? startAt : Math.max(startAt ?? 0, this.ctx.currentTime + .025);
    const settings = this.countIn;
    this.leadingCount = withCount && settings ? { start, settings } : null;
    this.startedAt = start + (this.leadingCount ? settings.duration / this.rate : 0);
    if (this.leadingCount && !following) this.scheduleClicks(start, settings);
    if (this.loop && this.countBetween && settings) {
      const gap = settings.duration / this.rate;
      const audio = (this.loop.end - this.loop.start) / this.rate;
      const firstDuration = (this.loop.end - this.position) / this.rate;
      const first = this.startedAt + firstDuration;
      this.repeat = { first, next: first, gap, audio, cycle: gap + audio, settings };
      this.playFirstSegment(false, firstDuration);
      this.fillRepeatSchedule();
      this.repeatTimer = setInterval(() => this.fillRepeatSchedule(), 120);
    } else {
      this.playFirstSegment(Boolean(this.loop));
    }
  }

  playFirstSegment(looped, length) {
    const when = this.following ? Math.max(this.startedAt, this.ctx.currentTime + .01) : this.startedAt;
    const missed = when - this.startedAt;
    if (length !== undefined && missed >= length) return;
    let position = this.position + missed * this.rate;
    if (looped && position >= this.loop.end) {
      position = this.loop.start + (position - this.loop.end) % (this.loop.end - this.loop.start);
    }
    this.playSegment(when, position, looped, length === undefined ? undefined : length - missed);
  }

  fillRepeatSchedule() {
    const repeat = this.repeat;
    if (!repeat) return;
    const now = this.ctx.currentTime;
    if (repeat.next + repeat.cycle < now) {
      repeat.next += Math.floor((now - repeat.next) / repeat.cycle) * repeat.cycle;
    }
    while (repeat.next <= now + 1.5) {
      const countAt = repeat.next;
      const audioAt = countAt + repeat.gap;
      const when = Math.max(audioAt, now + .01);
      const missed = when - audioAt;
      if (!this.following) this.scheduleClicks(countAt, repeat.settings);
      if (missed < repeat.audio) {
        this.playSegment(when, this.loop.start + missed * this.rate, false, repeat.audio - missed);
      }
      repeat.next += repeat.cycle;
    }
  }

  stickSound() {
    if (this.stick) return this.stick;
    const rate = this.ctx.sampleRate || 44100;
    const length = Math.round(rate * .036);
    this.stick = this.ctx.createBuffer(1, length, rate);
    const data = this.stick.getChannelData(0);
    let seed = 7136;
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const transient = (noise - previous) * .24 * Math.exp(-t * 510);
      const wood = (.47 * Math.sin(2 * Math.PI * 1720 * t) +
        .24 * Math.sin(2 * Math.PI * 2640 * t) + .13 * Math.sin(2 * Math.PI * 3520 * t)) * Math.exp(-t * 236);
      data[i] = (transient + wood) * Math.min(i / 5, 1);
      previous = noise;
    }
    return this.stick;
  }

  scheduleClicks(start, { interval, beats }) {
    for (let beat = 0; beat < beats; beat++) {
      const when = start + beat * interval / this.rate;
      if (when < this.ctx.currentTime) continue;
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      source.buffer = this.stickSound();
      source.playbackRate.value = beat === 0 ? .95 : 1.04;
      gain.gain.value = beat === 0 ? .48 : .32;
      source.connect(gain);
      gain.connect(this.master);
      const click = { source, gain };
      this.clicks.add(click);
      source.onended = () => {
        this.clicks.delete(click);
        source.disconnect();
        gain.disconnect();
      };
      source.start(when);
    }
  }

  playSegment(when, seconds, looped, length) {
    for (const [index, track] of this.tracks.entries()) {
      const buffer = this.playbackBuffers[index];
      const position = seconds / this.rate;
      if (!looped && (buffer.duration <= position || length === 0)) continue;
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      let offset = position;
      let playback = buffer;
      if (looped) {
        const start = this.loop.start / this.rate;
        const end = this.loop.end / this.rate;
        if (buffer.duration <= start) continue;
        source.loop = true;
        source.loopStart = start;
        source.loopEnd = end;
        if (buffer.duration < end) {
          playback = this.loopSlice(buffer, start, end);
          source.loopStart = 0;
          source.loopEnd = end - start;
          offset = position - start;
        }
      }
      source.buffer = playback;
      source.connect(gain);
      gain.connect(this.master);
      const node = { source, gain, track };
      this.nodes.push(node);
      gain.gain.value = track.mute ? 0 : track.volume;
      source.onended = () => {
        const position = this.nodes.indexOf(node);
        if (position >= 0) this.nodes.splice(position, 1);
        source.disconnect();
        gain.disconnect();
      };
      if (length === undefined) source.start(when, offset);
      else source.start(when, offset, Math.min(length, playback.duration - offset));
    }
  }

  loopSlice(buffer, start, end) {
    const rate = buffer.sampleRate;
    const first = Math.round(start * rate);
    const count = Math.ceil((end - start) * rate);
    const padded = this.ctx.createBuffer(buffer.numberOfChannels, count, rate);
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      const samples = buffer.getChannelData(i).subarray(first, first + count);
      padded.getChannelData(i).set(samples);
    }
    return padded;
  }

  setLoop(loop, position = this.now()) {
    this.loop = loop;
    this.seek(loop && (position < loop.start || position >= loop.end) ? loop.start : position);
  }

  setRate(rate, buffers) {
    this.rate = rate;
    this.playbackBuffers = buffers;
  }

  stopNodes() {
    clearInterval(this.repeatTimer);
    this.repeatTimer = null;
    this.repeat = null;
    this.leadingCount = null;
    for (const { source, gain } of [...this.nodes, ...this.clicks]) {
      source.onended = null;
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    this.nodes = [];
    this.clicks.clear();
  }

  pause() {
    this.position = this.now();
    this.playing = false;
    this.stopNodes();
  }

  seek(seconds) {
    this.position = Math.max(0, Math.min(seconds, this.duration));
    if (this.playing) {
      this.stopNodes();
      if (this.position < this.duration) this.schedule();
      else this.playing = false;
    }
  }

  mix(smooth = true) {
    for (const { track, gain } of this.nodes) {
      const value = track.mute ? 0 : track.volume;
      if (smooth) gain.gain.setTargetAtTime(value, this.ctx.currentTime, .012);
      else gain.gain.value = value;
    }
  }
}

export function peaksFor(tracks, duration, resolution = 320) {
  const combined = new Float32Array(resolution);
  for (const track of tracks) {
    const samples = track.buffer.getChannelData(0);
    const interval = duration * track.buffer.sampleRate / resolution;
    for (let bin = 0; bin < resolution; bin++) {
      const start = Math.floor(bin * interval);
      const end = Math.min(samples.length, Math.floor((bin + 1) * interval));
      let peak = 0;
      for (let sample = start; sample < end; sample += Math.max(1, Math.floor(interval / 96))) {
        peak = Math.max(peak, Math.abs(samples[sample]));
      }
      combined[bin] = Math.max(combined[bin], peak);
    }
  }
  const max = Math.max(.05, ...combined);
  return combined.map(value => Math.sqrt(value / max));
}

const demoBpm = 112;

export const demo = {
  id: 'demo', title: 'Kappale reeniksestä', bpm: demoBpm, meter: '4/4', unit: 4, offset: 0,
  chart: `# Intro
| [Am] | [F] | [C] | [G] |
# Säkeistö
[Am]Mitä kaikkea voinkaan tehdä? | [F]Luoda sointuja ja kirjoittaa
[C]Raahaan soinnun sanan päälle | [G]tuplaklikkaan, vaihdan sanat
[Am]Napsautan kertosäettä | [F]ja se kiertää uudestaan
[C]Hiljennän yhden raidan | [G]hidastan ja harjoittelen
# Kertosäe
<!-- reenis:repeat 3 -->
[F]Nyt yhteissoitto alkaa | [C]avaa kutsulinkki
| @1: [G]Sä voit valita nuotit @2: Soitetaan vielä kerran @3: Vielä viimeinen kierros | @1: [Am]tai laulaa sanoista @2: ja lopuksi kumarretaan @3: ja kiitos kaikille |`
};

export function demoTracks(ctx) {
  const rate = 22050;
  const beat = 60 / demoBpm;
  const chorus = [1, 2, 3, 0];
  const sequence = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, ...chorus, ...chorus, ...chorus];
  const duration = sequence.length * 4 * beat;
  const length = Math.ceil(duration * rate);
  const tracks = ['Rummut', 'Basso', 'Piano', 'Kitara', 'Melodia'].map((name, index) => ({
    name, buffer: ctx.createBuffer(1, length, rate), volume: [.78, .66, .57, .49, .68][index],
    mute: false
  }));
  const channels = tracks.map(track => track.buffer.getChannelData(0));
  const voicings = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]];
  let seed = 4191;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const sine = x => Math.sin(2 * Math.PI * x);
  const tone = (channel, time, seconds, sound) => {
    const start = Math.round(time * rate);
    const end = Math.min(length, start + Math.round(seconds * rate));
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate;
      const fade = Math.min(1, t * 325, (end - i) / 135);
      channels[channel][i] += fade * sound(t);
    }
  };
  const note = (channel, time, midi, length, strength, decay, harmonic) => {
    const pitch = 440 * 2 ** ((midi - 69) / 12);
    tone(channel, time, length, t => {
      const x = t * pitch;
      return strength * Math.exp(-t * decay) * (sine(x) + harmonic * sine(2 * x) + harmonic * .38 * sine(3 * x));
    });
  };
  const piano = [];
  sequence.forEach((chord, bar) => {
    const notes = voicings[chord];
    for (let step = 0; step < 8; step++) {
      const time = (bar * 4 + step / 2) * beat;
      if (step === 0 || step === 4 || (bar % 2 && step === 7)) {
        tone(0, time, .29, t => .48 * sine(46 * t + 3 * (1 - Math.exp(-t * 31))) * Math.exp(-t * 13));
      }
      if (step === 2 || step === 6) {
        tone(0, time, .16, t => (.29 * random() + .14 * sine(172 * t)) * Math.exp(-t * 25));
      }
      tone(0, time, .055, t => .105 * random() * Math.exp(-t * 58));
      if (step % 2 === 0) {
        note(1, time, notes[0] - (step === 6 ? 5 : 0), beat * .85, .24, 2.8, .23);
      }
      if (step === 0 || step === 4) {
        const upper = notes.slice(1).map(pitch => pitch < 60 ? pitch + 12 : pitch);
        piano.push({ at: bar * 4 + step / 2, pitch: notes[0] + 12, length: 2 });
        if (step === 0) {
          upper.forEach(pitch => piano.push({ at: bar * 4, pitch, length: 2 }));
        } else {
          upper.forEach((pitch, i) => piano.push({ at: bar * 4 + 2 + i * .5, pitch, length: .5 }));
        }
      }
      if (step % 2 === 1) {
        note(3, time, notes[1 + ((step + 1) / 2) % 3] + 12, beat * .66, .14, 10, .42);
      }
      if (bar >= 4 && [0, 3, 5].includes(step)) {
        const pitch = notes[step === 3 ? 3 : 2] + (bar >= 12 ? 12 : 0);
        const frequency = 440 * 2 ** ((pitch - 69) / 12);
        tone(4, time, beat * (step === 0 ? 1.16 : .8), t => {
          const phase = frequency * t + .055 * sine(5.2 * t);
          return .17 * Math.min(1, t * 15) * Math.exp(-t * 2.5) * (sine(phase) + .25 * sine(2 * phase));
        });
      }
    }
  });
  for (const { at, pitch, length } of piano) {
    note(2, at * beat, pitch, length * beat, .095, 3.6, .37);
  }
  tracks[2].midiFile = new Blob([pianoMidi(piano, demoBpm)], { type: 'audio/midi' });
  tracks[2].midiName = 'Kappale reeniksestä – Piano.mid';
  return tracks;
}
