import { FOLDER } from './drive.mjs';
import { namedFile, jsonBlob } from './song-files.mjs';

export const playbackRates = Array.from({ length: 11 }, (_, i) => (20 - i) / 20);
export const SESSION_NAME = 'sessio.json';
const SESSION_POINTER = 'reenisSessio';

export class SessionTakenError extends Error {
  constructor() { super('Bändillä on jo aktiivinen ohjaaja. Liity sessioon osallistujana.'); }
}

async function sessionFolder(drive, parent, name, create) {
  const found = namedFile(await drive.children(parent), name);
  if (found && found.mimeType !== FOLDER) throw new Error(name + ' pitää olla Drive-kansio.');
  return found ?? (create ? drive.folder(name, parent.id) : null);
}

export async function bandSessionFile(drive, root, initial) {
  const band = await drive.get(root.id);
  const stored = band.appProperties?.[SESSION_POINTER];
  if (stored) {
    const location = await drive.get(stored).catch(() => {
      throw new Error('Avaa bändin sessio.json Google-valitsimessa ja tarkista sen käyttöoikeus.');
    });
    if (!location.trashed && location.name.toLowerCase() === SESSION_NAME) return location;
  }
  const system = await sessionFolder(drive, band, '_reenis', Boolean(initial));
  if (!system) return null;
  const sessions = await sessionFolder(drive, system, 'sessiot', Boolean(initial));
  if (!sessions) return null;
  let file = namedFile(await drive.children(sessions), SESSION_NAME);
  if (file?.mimeType === FOLDER) throw new Error('sessio.json pitää olla tiedosto.');
  if (!file && initial) {
    file = await drive.upload({ name: SESSION_NAME, parents: [sessions.id], mimeType: 'application/json' }, jsonBlob(initial));
  }
  if (initial && file && band.isAppAuthorized !== false && band.capabilities?.canEdit !== false) {
    await drive.setAppProperties(band.id, { [SESSION_POINTER]: file.id });
  }
  return file;
}

export async function activeBandSession(drive, root) {
  const file = await bandSessionFile(drive, root);
  if (!file) return null;
  const signal = readSignal(await (await drive.media(file, AbortSignal.timeout(6000), true)).json());
  const modified = Date.parse(file.modifiedTime ?? '');
  const age = Date.now() - (Number.isFinite(modified) ? modified : signal.sentAt);
  if (signal.command.mode === 'ended' || Math.abs(age) > 20000) return null;
  return { id: file.id, songId: signal.song.id };
}

const kind = 'reenis-yhteissoitto';
const fileId = /^[A-Za-z0-9_-]{10,160}$/;
export const leadTime = 6500;

export function roomId(value) {
  const input = value.trim();
  if (fileId.test(input)) return input;
  try {
    const id = new URLSearchParams(new URL(input).hash.slice(1)).get('yhteissoitto');
    return fileId.test(id ?? '') ? id : null;
  } catch { return null; }
}

export function roomLink(id) {
  const url = new URL(location.href);
  url.hash = new URLSearchParams({ yhteissoitto: id }).toString();
  return url.href;
}

export function readSignal(signal) {
  if (signal?.kind !== kind || signal.version !== 2 || typeof signal.run !== 'string' || !signal.song ||
      typeof signal.song.id !== 'string' || typeof signal.song.title !== 'string' ||
      !Number.isFinite(signal.song.duration) || signal.song.duration <= 0 ||
      !Number.isFinite(signal.sentAt) || !Number.isSafeInteger(signal.beacon)) {
    throw new Error('Tiedosto ei ole reeniksen yhteissoittosessio.');
  }
  const command = signal.command;
  const bounded = value => Number.isFinite(value) && value >= 0 && value <= signal.song.duration;
  if (!command || !['ready', 'play', 'pause', 'ended'].includes(command.mode) || !bounded(command.position) ||
      (command.mode === 'play' && (!Number.isFinite(command.startAt) || !playbackRates.includes(command.rate))) ||
      (command.loop && (!bounded(command.loop.start) || !bounded(command.loop.end) ||
        command.loop.end - command.loop.start < .099999)) ||
      (command.count && (!Number.isFinite(command.count.duration) || command.count.duration <= 0 ||
        !Number.isFinite(command.count.interval) || command.count.interval <= 0 ||
        !Number.isInteger(command.count.beats) || command.count.beats < 1))) {
    throw new Error('Yhteissoittotiedoston toistotieto on virheellinen.');
  }
  return signal;
}

export function projectRoom(signal, time) {
  const { command, song } = signal;
  const { mode, position, startAt, rate, loop, count, initial, between } = command;
  if (mode !== 'play') return { time: position, playing: false, waiting: 0, count: null, loop };
  const remaining = Math.max(0, startAt - time);
  if (remaining) return { time: position, playing: true, waiting: remaining, count: null, loop };
  let elapsed = Math.max(0, time - startAt) / 1000 * rate;
  const countBeat = value => ({
    current: Math.min(count.beats, Math.floor(value / count.interval + 1e-9) + 1), total: count.beats
  });
  if (count && initial) {
    if (elapsed < count.duration) return { time: position, playing: true, waiting: 0, count: countBeat(elapsed), loop };
    elapsed -= count.duration;
  }
  if (loop && position + elapsed >= loop.end) {
    const gap = count && between ? count.duration : 0;
    const cycle = loop.end - loop.start + gap;
    const within = (elapsed - (loop.end - position)) % cycle;
    return { time: loop.start + Math.max(0, within - gap), playing: true, waiting: 0,
      count: within < gap ? countBeat(within) : null, loop };
  }
  return { time: Math.min(song.duration, position + elapsed), playing: position + elapsed < song.duration,
    waiting: 0, count: null, loop };
}

export class RoomClock {
  constructor() {
    // Use the device's wall clock as the shared reference, but advance it
    // monotonically. A polled Drive update includes write and delivery delay.
    this.origin = Date.now() - performance.now();
  }

  now() {
    return performance.now() + this.origin;
  }
}

export class DriveSession {
  constructor(drive, onSignal, onError) {
    this.drive = drive;
    this.onSignal = onSignal;
    this.onError = onError;
    this.clock = new RoomClock();
    this.abort = new AbortController();
    this.queue = Promise.resolve();
    this.nextBeacon = 0;
  }

  async create(root, song, position) {
    this.role = 'lead';
    const ready = { kind, version: 2, run: crypto.randomUUID(), song, beacon: 0, sentAt: this.clock.now(),
      command: { mode: 'ready', position } };
    const initial = { ...ready, command: { mode: 'ended', position } };
    const file = await bandSessionFile(this.drive, root, initial);
    if (file.capabilities?.canEdit === false || file.isAppAuthorized === false) {
      throw new Error('Valitse sessio.json Google-valitsimessa ja tarkista tiedoston muokkausoikeus.');
    }
    this.id = file.id;
    this.root = root.id;
    const existing = await this.readFile();
    const stamp = Date.parse(file.modifiedTime ?? '');
    if (existing.command.mode !== 'ended') {
      if (!(Number.isFinite(stamp) && Date.now() - stamp > 20000)) throw new SessionTakenError();
      // A device clock can be out of step with Drive's modification time.
      await new Promise(resolve => setTimeout(resolve, 2400));
      const current = await this.readFile();
      if (current.command.mode !== 'ended' && (current.run !== existing.run || current.beacon !== existing.beacon)) {
        throw new SessionTakenError();
      }
    }
    await this.drive.upload({}, this.blob(ready), this.id, this.operationSignal(9000));
    this.signal = ready;
    await this.checkLead();
    this.heartbeat();
  }

  async readFile() {
    const response = await this.drive.media({ id: this.id }, this.operationSignal(6200), true);
    const received = performance.now();
    const signal = readSignal(await response.json());
    return Object.assign(signal, { received });
  }

  async checkLead() {
    const signal = await this.readFile();
    if (signal.run !== this.signal.run) throw new SessionTakenError();
    // The pointer also detects competing first starts in a folder that allowed duplicate names.
    const root = await this.drive.get(this.root);
    if (root.appProperties?.[SESSION_POINTER] && root.appProperties[SESSION_POINTER] !== this.id) {
      throw new SessionTakenError();
    }
  }

  operationSignal(timeout) {
    return AbortSignal.any([this.abort.signal, AbortSignal.timeout(timeout)]);
  }

  blob(signal) {
    return new Blob([JSON.stringify(signal)], { type: 'application/json' });
  }

  publish(command) {
    const request = this.queue.catch(() => {}).then(async () => {
      if (this.abort.signal.aborted) return;
      await this.checkLead();
      const next = { ...this.signal, sentAt: this.clock.now(), beacon: ++this.nextBeacon,
        command: command ?? this.signal.command };
      await this.drive.upload({}, this.blob(next), this.id, this.operationSignal(5300));
      this.signal = next;
      if (!this.abort.signal.aborted) this.onSignal(next);
    });
    this.queue = request;
    return request;
  }

  heartbeat() {
    this.timer = setTimeout(async () => {
      try { await this.publish(); }
      catch (error) { this.onError(error); }
      if (!this.abort.signal.aborted) this.heartbeat();
    }, 1500);
  }

  async read() {
    const { received, ...signal } = await this.readFile();
    if (this.signal?.run === signal.run && signal.beacon <= this.signal.beacon) return;
    if (this.abort.signal.aborted) return;
    this.signal = signal;
    this.lastUpdate = received;
    this.onSignal(signal);
  }

  async join(id) {
    this.role = 'guest';
    this.id = id;
    await this.read();
    this.poll();
  }

  poll() {
    this.timer = setTimeout(async () => {
      try {
        await this.read();
        if (performance.now() - this.lastUpdate > 15000) {
          throw new Error('Ohjaajan Drive-tiedostosta ei ole tullut uutta aikamerkkiä.');
        }
      } catch (error) {
        if (!this.abort.signal.aborted) this.onError(error);
      }
      if (!this.abort.signal.aborted) this.poll();
    }, this.signal?.command.mode === 'play' ? 400 : 550);
  }

  close() {
    clearTimeout(this.timer);
    this.abort.abort();
  }
}
