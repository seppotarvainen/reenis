import { defaults, readSheet } from './chart.mjs';
import { FOLDER, isAudio } from './drive.mjs';

export const SETTINGS = 'config.json';
export const SHEET = 'sheet.reenis.json';
const MARKDOWN_LYRICS = 'sanat.md';
export const TEXT_LYRICS = 'sanat.txt';

export function nameKey(name) {
  return name.normalize('NFC').toLowerCase();
}

export function isDraftSong(folder) {
  return folder?.appProperties?.published === 'false';
}

export function canSeeSongFolder(folder, viewerId) {
  return Boolean(folder?.mimeType === FOLDER && !folder.trashed && nameKey(folder.name) !== '_reenis' &&
    folder.appProperties?.reenisState !== 'importing' &&
    (!isDraftSong(folder) || (viewerId && folder.appProperties.reenisDraftOwner === viewerId)));
}

export function songTitle(folderName) {
  const title = folderName.replace(/_+/g, ' ').trim();
  return title ? title.replace(/^./u, first => first.toLocaleUpperCase('fi')) : 'Nimetön biisi';
}

export function fileStem(name) {
  return name.replace(/\.[^.]+$/, '');
}

export function namedFile(files, name) {
  const matches = files.filter(file => nameKey(file.name) === nameKey(name));
  if (matches.length > 1) throw new Error('Drive-kansiossa on useampi tiedosto nimellä ' + name + '.');
  return matches[0] ?? null;
}

export function findSongFiles(files) {
  const sheetFile = namedFile(files, SHEET);
  return { configFile: namedFile(files, SETTINGS), sheetFile,
    lyricsFile: sheetFile ?? namedFile(files, MARKDOWN_LYRICS) ?? namedFile(files, TEXT_LYRICS) };
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export function readSongSettings(raw, title, chart) {
  if (!object(raw) || (raw.tracks !== undefined && !object(raw.tracks))) {
    throw new Error('config.json pitää kirjoittaa JSON-objektina. Käytä raitojen avaimina äänitiedostojen nimiä.');
  }
  const { bpm = defaults.bpm, meter = defaults.meter, unit = defaults.unit, offset = defaults.offset, barsPerRow } = raw;
  return { ...readSheet({ title, chart, bpm, meter, unit, offset, barsPerRow }), trackSettings: raw.tracks ?? {} };
}

export function trackSources(files, settings, order) {
  const byFilename = new Map(Object.entries(settings).map(([key, value]) => [nameKey(key), value]));
  const midi = files.filter(file => /\.midi?$/i.test(file.name));
  const audio = files.filter(isAudio);
  if (Array.isArray(order)) {
    const positions = new Map(order.map((id, index) => [id, index]));
    const position = file => positions.get(file.id) ?? order.length;
    audio.sort((a, b) => position(a) - position(b));
  }
  return audio.map(file => {
    const track = byFilename.get(nameKey(file.name));
    const options = object(track) ? track : {};
    const target = options.midi === null ? [] : midi.filter(candidate => typeof options.midi === 'string'
      ? nameKey(candidate.name) === nameKey(options.midi)
      : nameKey(fileStem(candidate.name)) === nameKey(fileStem(file.name)));
    const matched = target.length === 1 ? target[0] : null;
    return { file, metadata: {
      name: options.name, icon: options.icon, color: options.color,
      midiId: matched?.id, midiName: matched?.name, fileName: file.name
    }, midiIssue: target.length > 1 || (typeof options.midi === 'string' && !matched) };
  });
}

export function moveTrackOrder(previous, visible) {
  const ids = new Set(visible);
  let index = 0;
  return previous.map(id => ids.has(id) ? visible[index++] : id);
}

export function updateTrackSettings(settings, file, changes) {
  const entries = Object.entries(settings);
  const prior = entries.find(([key]) => nameKey(key) === nameKey(file));
  const current = object(prior?.[1]) ? prior[1] : {};
  return Object.fromEntries([
    ...entries.filter(([key]) => nameKey(key) !== nameKey(file)),
    [file, { ...current, ...changes }]
  ]);
}

export function songSettings({ bpm, meter, unit, offset, barsPerRow }) {
  return { bpm, meter, unit, offset, barsPerRow };
}

export function readReenisChart(value) {
  if (!object(value) || value.version !== 1 || typeof value.chart !== 'string') {
    throw new Error('Reeniksen sheet.reenis.json on virheellinen.');
  }
  return value.chart;
}

export function reenisChartBlob(chart) {
  return jsonBlob({ version: 1, chart });
}

export function jsonBlob(value) {
  return new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' });
}

export function saveNamedFile(drive, folder, file, name, blob) {
  const metadata = file ? {} : { name, parents: [folder], mimeType: blob.type };
  return drive.upload(metadata, blob, file?.id);
}

function checkFileIdentity(current, previous, name, writing) {
  if (current?.id !== previous?.id) throw new Error(name + ' on lisätty, siirretty tai poistettu Drivessa. Avaa biisi uudelleen.');
  if (writing && (current?.capabilities?.canEdit === false || current?.isAppAuthorized === false)) {
    throw new Error('Avaa ' + name + ' Google-valitsimessa ja tarkista sen muokkausoikeus.');
  }
}

const changedFile = name => new Error(name + ' on muuttunut Drivessa. Avaa biisi uudelleen.');

export function checkSongFile(current, previous, name, writing = true) {
  checkFileIdentity(current, previous, name, writing);
  if (current && current.version !== previous.version) throw changedFile(name);
}

export async function checkConfigFile(drive, current, previous, settings) {
  checkFileIdentity(current, previous, SETTINGS, true);
  if (!current) return;
  const stored = await (await drive.media(current, undefined, true)).json();
  const orderedJson = value => JSON.stringify(value, (_, entry) => object(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]]))
    : entry);
  if (orderedJson(stored) !== orderedJson(settings)) throw changedFile(SETTINGS);
}

export async function checkSheetFile(drive, current, previous, chart) {
  checkFileIdentity(current, previous, SHEET, true);
  if (!current || (current.version && current.version === previous.version)) return;
  const stored = await (await drive.media(current, undefined, true)).json();
  if (readReenisChart(stored) !== chart) throw changedFile(SHEET);
}
