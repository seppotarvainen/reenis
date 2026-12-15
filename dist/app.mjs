import { prepareOffline, checkShell, storeOfflineSong, offlineSong, offlineSongs, removeOfflineSong } from './offline.mjs';
import { quickChartSource, dragQuickChord } from './chart-quick.mjs';
import { ChartEditor } from './chart-edit.mjs';
import { DriveSession, SessionTakenError, bandSessionFile, activeBandSession, SESSION_NAME,
  projectRoom, roomId, roomLink, leadTime, playbackRates } from './ensemble.mjs';
import { Player, resumePlayback, demo, demoTracks, peaksFor } from './audio.mjs';
import { stretchTracks } from './stretch.mjs';
import { loopRange, trackIcons, trackColors, trackAppearance, beatPulse,
  chartTimeline, sectionRepeatCue } from './practice.mjs';
import { readMidi } from './midi.mjs';
import { scoreMeasures, renderNotation } from './score.mjs';
import { defaults, barLyrics, chartDisplayRows, chartDisplayColumns, docsRtf, parseChart, readSheet, meterBeats,
  normalizeBarsPerRow, chordBeat, chordBeatInBar, timedBarGroups, lyricsForPass, formatRepeatLyrics } from './chart.mjs';
import { fitLyricTrack, fitLyricTracks } from './lyric-layout.mjs';
import { fitChordTracks } from './chord-layout.mjs';
import { Drive, FOLDER, isAudio } from './drive.mjs';
import { SETTINGS, SHEET, isDraftSong, canSeeSongFolder, songTitle, fileStem, nameKey, findSongFiles, readSongSettings, trackSources,
  updateTrackSettings, moveTrackOrder, songSettings, readReenisChart, reenisChartBlob, jsonBlob, saveNamedFile,
  checkSongFile, checkConfigFile, checkSheetFile } from './song-files.mjs';
import { googleConfig } from './config.mjs';
import { chordTransposer, transposeChart } from './transpose.mjs';

const $ = id => document.getElementById(id);
const player = new Player();
const guestPlayer = new Player();
const drive = new Drive();
const editor = $('editor-form');
const trackForm = $('track-form');
const folderKey = 'reenis.folder.v1';
const demoKey = 'reenis.demo.v2';
const scoreTextKey = 'reenis.score-text.v1';
const countKey = 'reenis.count-in.v1';
const notationKey = 'reenis.chord-notation.v1';
const emptySong = { ...defaults, id: null };
const cleanSheet = ({ title, chart, ...data }) => ({ title, chart, ...songSettings(data),
  barsPerRow: normalizeBarsPerRow(data.barsPerRow) });
const iconPaths = {
  ensemble: '<circle cx="9" cy="7" r="3"/><path d="M3 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 4a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
  pulse: '<path d="M2 12h4l2-5 4 11 4-14 2 8h4"/>',
  drive: '<path d="M8 3h7l7 12-3.5 6h-14L1 15zM8 3l7 12m7 0H8L4.5 21M8 15l3.5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  doc: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  pause: '<path d="M8 5h3v14H8zm6 0h3v14h-3z"/>',
  restart: '<path d="M3 10a8 8 0 1 1 2 8M3 5v5h5"/>',
  library: '<path d="M4 5h4v14H4zM9 5h4v14H9zM14 6l4-1 4 13-4 1z"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  collapse: '<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>',
  percussion: '<path d="m12 2 8 7-8 12L4 9zM4 9h16m-8-7v19"/>',
  synth: '<path d="M2 12h4l2-5 4 11 4-14 2 8h4"/>',
  music: '<path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>',
  edit: '<path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4"/>',
  sliders: '<path d="M5 3v8m0 4v6m7-18v3m0 4v11m7-18v11m0 4v3M2 11h6m1-5h6m1 8h6"/>',
  volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  folder: '<path d="M3 5h7l2 3h9v11H3z"/>',
  drums: '<ellipse cx="12" cy="7" rx="9" ry="4"/><path d="M3 7v9c0 2 4 4 9 4s9-2 9-4V7m-13 4v7m8-7v7"/>',
  bass: '<path d="m15 4 2 2 3-3 1 1-3 3 2 2-7 6c0 3-2 6-5 6a5 5 0 0 1-5-5c0-3 3-5 6-5z"/><circle cx="8" cy="16" r="1"/>',
  piano: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16M7 4v8h4V4m2 0v8h4V4"/>',
  guitar: '<path d="m19 3 2 2-7 8c1 3-1 5-2 6-2 2-5 3-8 0s-2-6 0-8c2-2 4-2 6-1z"/><circle cx="8" cy="15" r="2"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6"/>'
};

function readLocal(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* usable for this session */ }
}

const performanceTextKey = 'reenis.performance-text.v1';
const performanceTextKinds = ['lyrics', 'chords', 'marks'];
const storedTextSizes = readLocal(performanceTextKey);
const performanceTextSizes = Object.fromEntries(performanceTextKinds.map(kind => {
  const size = storedTextSizes?.[kind];
  return [kind, Number.isInteger(size) && size >= 75 && size <= 150 ? size : 100];
}));

const notationOptions = ['auto', 'finnish-b', 'finnish-bb', 'international'];
const storedNotation = readLocal(notationKey);
let chordNotation = notationOptions.includes(storedNotation) ? storedNotation : 'auto';
const viewShifts = new Map();
const shiftKey = id => 'reenis.chord-shift.v1:' + id;
function viewShift() {
  if (!song.id) return 0;
  if (!viewShifts.has(song.id)) {
    const shift = readLocal(shiftKey(song.id));
    viewShifts.set(song.id, Number.isInteger(shift) && Math.abs(shift) <= 11 ? shift : 0);
  }
  return viewShifts.get(song.id);
}

const cachedDemo = readLocal(demoKey);
try { if (cachedDemo) Object.assign(demo, cleanSheet(readSheet(cachedDemo))); } catch { /* use original demo */ }
const config = googleConfig;
try { localStorage.removeItem('reenis.google.v1'); } catch { /* Storage can be unavailable. */ }
let root = null;
let library = [];
let song = emptySong;
let songStorage = null;
let editingChart = false;
let savingChart = false;
let quickForm = null;
let savingQuick = false;
let seekClick;
const visualEditor = new ChartEditor($('chart-edit-sheet'), $('chord-dialog'));
visualEditor.onChange = rememberChartDraft;
let chartDraftBase = '';
let chartDraftSnapshot = '';
let chartDraftChanged = false;
let chartDraftStored = true;
let editMode = 'edit';
let importDraft = null;
let waitingRestore = null;
let chart;
let timeline = chartTimeline([]);
let viewChord = symbol => symbol;
let measures = [];
let repeatLyricTracks = new Map();
let displayedLyricSection = null;
let displayedLyricPass = 1;
let repeatCues = new Map();
let repeatPosition = null;
let activeMeasure = null;
let scoreTrack = null;
let scoreJob = null;
let scoreData = null;
let scoreBars = [];
let scoreColumns = 0;
let activeScoreBar = null;
const parsedMidi = new WeakMap();
let waveform = new Float32Array();
let frame = 0;
let noticeTimer;
let loadJob;
let busy = false;
let publishingSong = false;
let starting = false;
let room = null;
let roomBusy = false;
let roomError = '';
let roomOffline = false;
let roomStarted = 0;
let guestMutes = new Map();
let guestAudio = null;
let inviteId = null;
let returnToRoom = false;
let loopStart = null;
let loopEnd = null;
let selectedBar = null;
let selectedSection = null;
let sectionButtons = [];
let tempoJob = null;
let resumeAfterTempo = false;
let trackBeingEdited = null;
let trackDraft = null;
let trackSaving = false;
let draggedTrack = null;
const canvasStyle = getComputedStyle(document.documentElement);
const color = name => canvasStyle.getPropertyValue('--' + name).trim();
const waveColors = Object.fromEntries([
  'wave-line', 'wave-unplayed', 'wave-played', 'wave-progress',
  'loop-zone', 'mint', 'pink', 'orange'
].map(name => [name, color(name)]));

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = iconPaths[name] ?? iconPaths.music;
  return svg;
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function notify(message, url, text = 'Avaa') {
  const notice = $('notice');
  notice.replaceChildren(document.createTextNode(message));
  if (url) {
    const link = el('a', '', text);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    notice.append(link);
  }
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, url ? 40000 : 9000);
}

function fmt(time) {
  const seconds = Math.floor(time);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function friendlyError(error) {
  return error instanceof Error ? error.message : String(error);
}

function guestView() {
  if (room?.role !== 'guest') return null;
  const signal = room.signal;
  if (!signal || signal.song.id !== song.id || roomOffline) {
    return { time: 0, duration: player.duration, playing: false, waiting: 0, count: null, loop: null };
  }
  return { ...projectRoom(signal, room.clock.now()), duration: signal.song.duration };
}

function renderRoom() {
  const active = Boolean(room?.id && room.signal);
  const guest = room?.role === 'guest';
  document.body.classList.toggle('session-guest', guest);
  $('ensemble-active').hidden = !active;
  $('ensemble-active').setAttribute('aria-label', guest ? 'Yhteissoitto' : 'Ohjaaja');
  $('ensemble-role').textContent = guest ? 'Yhteissoitto' : 'Ohjaaja';
  $('ensemble-setup').hidden = active;
  $('ensemble-controls').hidden = !active;
  $('ensemble-drive').hidden = drive.connected;
  $('ensemble-create').disabled = roomBusy || !drive.connected || !root || !player.duration || song.offline || isDraftSong(song.folder) ||
    Boolean(loadJob || tempoJob) || root?.capabilities?.canAddChildren === false;
  $('ensemble-join').disabled = roomBusy || !drive.connected;
  $('ensemble-pick').disabled = roomBusy || !drive.connected || !config.apiKey || !config.projectNumber;
  $('ensemble-error').textContent = roomError;
  $('ensemble-song').hidden = !(guest && room.signal && song.id !== room.signal.song.id);
  $('ensemble-end').disabled = roomBusy;
  $('ensemble-end').textContent = guest ? 'Poistu sessiosta' : 'Lopeta sessio';
  if (active) {
    const link = roomLink(room.id);
    if ($('ensemble-link').value !== link) $('ensemble-link').value = link;
    const title = room.signal.song.title;
    $('ensemble-status').textContent = guest
      ? (song.id === room.signal.song.id ? 'Mukana sessiossa · ' + title + '. Voit avata haluamasi raidat omasta mikseristä.'
        : 'Avaa session biisi ”' + title + '”.')
      : 'Ohjaat sessiota · ' + title + '. Jaa kutsulinkki bändille. Toisto ajastetaan noin 6,5 sekunnin päähän.';
  } else {
    $('ensemble-status').textContent = drive.connected
      ? (isDraftSong(song.folder) ? 'Julkaise biisi ennen yhteissoiton aloittamista.'
        : 'Aloita sessio nykyiselle biisille jaetussa Drive-kansiossa tai liity kutsulinkillä.')
      : 'Yhdistä Google Drive, jotta voit aloittaa session tai liittyä kutsulinkillä.';
  }
  $('library-button').disabled = savingQuick || trackSaving || room?.role === 'lead';
  $('home-button').disabled = savingQuick || trackSaving || room?.role === 'lead';
  $('drive-button').disabled = savingQuick || trackSaving || Boolean(room);
  $('ensemble-button').disabled = savingQuick || trackSaving || Boolean(song.offline);
  $('offline-save').hidden = !song.folder || isDraftSong(song.folder) || Boolean(room) || editingChart;
  $('offline-save').disabled = savingOffline || Boolean(loadJob) || savingQuick || trackSaving;
  $('home-offline').disabled = Boolean(room) || roomBusy;
  $('edit').disabled = !canEditSong() || !canEditChart();
  $('chart-import').disabled = savingChart || $('edit').disabled;
  $('transpose').disabled = !song.id || Boolean(loadJob) || savingQuick ||
    !chart?.rows.some(row => row.bars?.some(bar => bar.words.some(word => word.chord)));
  $('timing').disabled = !canEditSettings();
  renderPublishing();
  updateQuickAvailability();
}

function showEnsemble() {
  if (inviteId && !room) $('ensemble-invite').value = roomLink(inviteId);
  renderRoom();
  if (!$('ensemble-dialog').open) $('ensemble-dialog').showModal();
}

function receiveRoom(signal) {
  const recovered = roomOffline;
  roomOffline = false;
  if (roomError && !roomBusy) {
    roomError = '';
    renderRoom();
  }
  if (room?.role !== 'guest') return;
  if (signal.command.mode === 'ended') {
    leaveRoom();
    notify('Ohjaaja lopetti yhteissoiton.');
    return;
  }
  syncGuestAudio();
  if (signal.song.id !== song.id || loadJob) {
    renderRoom();
    return;
  }
  if (signal.command.mode === 'play' && roomStarted !== signal.command.startAt) {
    roomStarted = signal.command.startAt;
    setPerformance(true);
  }
  cancelAnimationFrame(frame);
  tick();
  if (recovered) renderRoom();
}

function roomConnectionError(error) {
  if (!room) return;
  if (error instanceof SessionTakenError && room.role === 'lead') {
    leaveRoom();
    notify(friendlyError(error));
    return;
  }
  roomError = friendlyError(error);
  if (room.role === 'guest' && performance.now() - (room.lastUpdate ?? 0) > 15000) {
    if (!roomOffline) notify('Yhteissoiton yhteys Driveen katkesi.');
    roomOffline = true;
    stopGuestAudio();
    updateTime(true);
  }
  renderRoom();
}

function newRoom() {
  return new DriveSession(drive, receiveRoom, roomConnectionError);
}

async function createRoom() {
  if (roomBusy || room || !root || !drive.connected || !player.duration || song.offline || isDraftSong(song.folder)) return;
  pauseLocal();
  roomBusy = true;
  roomError = '';
  renderRoom();
  const next = newRoom();
  try {
    await next.create(root, { id: song.id, title: song.title, duration: player.duration }, player.now());
    room = next;
    lockQuickEditing(true);
    notify('Yhteissoittosessio luotiin. Kopioi kutsulinkki bändille.');
  } catch (error) {
    next.close();
    roomError = friendlyError(error);
  } finally {
    roomBusy = false;
    renderRoom();
    renderTracks();
    renderPracticeControls();
  }
}

async function joinRoom(id, canJoin = () => true) {
  if (!id || roomBusy || room) return;
  if (!drive.connected) {
    inviteId = id;
    openDriveForRoom();
    return;
  }
  pauseLocal();
  roomBusy = true;
  roomError = '';
  const next = newRoom();
  // The first read completes before we switch to the follower transport.
  const onSignal = next.onSignal;
  next.onSignal = () => {};
  renderRoom();
  try {
    await next.join(id);
    const sessionFolder = library.find(entry => entry.id === next.signal.song.id)?.folder ??
      await drive.get(next.signal.song.id).catch(() => null);
    if (isDraftSong(sessionFolder)) throw new Error('Sessio on käytettävissä vasta biisin julkaisun jälkeen.');
    if (!canJoin()) {
      next.close();
      return;
    }
    if (next.signal.command.mode === 'ended') throw new Error('Ohjaaja on lopettanut tämän session.');
    room = next;
    lockQuickEditing(true);
    setGuestTracks(player.tracks);
    next.onSignal = onSignal;
    inviteId = null;
    renderSong();
  } catch (error) {
    next.close();
    roomError = friendlyError(error) + ' Kokeile valita sessiotiedosto Drivesta ja tarkista kansion jako.';
  } finally {
    roomBusy = false;
    renderRoom();
    renderPracticeControls();
  }
}

function leaveRoom() {
  const current = room;
  if (!current) return;
  if (current.role === 'guest') {
    stopGuestAudio();
    for (const [track, mute] of guestMutes) track.mute = mute;
    guestMutes.clear();
    guestPlayer.use([]);
  }
  current.close();
  room = null;
  roomBusy = false;
  roomError = '';
  roomOffline = false;
  roomStarted = 0;
  if (new URLSearchParams(location.hash.slice(1)).has('yhteissoitto')) {
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(null, '', url);
  }
  pauseLocal();
  renderSong();
  renderRoom();
}

async function closeRoom() {
  if (!room || roomBusy) return;
  if (room.role === 'lead') {
    roomBusy = true;
    renderRoom();
    pauseLocal();
    try { await room.publish({ mode: 'ended', position: player.now() }); }
    catch { notify('Sessio suljettiin tältä laitteelta. Muut laitteet huomaavat yhteyden katkenneen.'); }
  }
  leaveRoom();
  $('ensemble-dialog').close();
}

function openDriveForRoom() {
  returnToRoom = true;
  if ($('ensemble-dialog').open) $('ensemble-dialog').close();
  showDrive();
}

const validDriveId = id => /^[A-Za-z0-9_-]+$/.test(id ?? '');

function songSlug(name) {
  return songTitle(name).normalize('NFKD').replace(/\p{Mark}/gu, '').toLocaleLowerCase('fi')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '') || 'biisi';
}

function songPath(url) {
  if (url.protocol === 'file:') return null;
  const match = /^(.*\/)([A-Za-z0-9_-]+)\/([^/.]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  try { return { base: match[1], folderId: match[2], slug: decodeURIComponent(match[3]) }; }
  catch { return null; }
}

function songRouteFromUrl() {
  const url = new URL(location.href);
  const path = songPath(url);
  const query = url.searchParams.get('biisi');
  const id = validDriveId(query) ? query : null;
  return path || id ? { ...path, id } : null;
}

function updateSongUrl(folder, { hash, push = false } = {}) {
  const url = new URL(location.href);
  const path = songPath(url);
  const parentId = folder?.parents?.includes(root?.id) ? root.id : folder?.parents?.[0] ?? root?.id;
  url.searchParams.delete('biisi');
  if (hash !== undefined) url.hash = hash;
  else if (folder && url.hash === '#demo') url.hash = '';
  if (folder && validDriveId(parentId) && url.protocol !== 'file:') {
    const slug = songSlug(folder.name);
    const base = path?.base ?? new URL('.', url).pathname;
    url.pathname = base + parentId + '/' + encodeURIComponent(slug);
    const ambiguous = library.some(entry => entry.id !== folder.id &&
      (entry.folder.parents?.includes(parentId) ?? root?.id === parentId) && songSlug(entry.folder.name) === slug);
    if (ambiguous) url.searchParams.set('biisi', folder.id);
  } else {
    if (path) url.pathname = path.base;
    if (folder) url.searchParams.set('biisi', folder.id);
  }
  if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](null, '', url);
}

async function pickRoom() {
  if (roomBusy || !drive.connected) return;
  $('ensemble-dialog').close();
  try {
    const [file] = await drive.pick(config, { parent: root?.id, sharedDrive: Boolean(root?.driveId),
      mimeTypes: 'application/json', title: 'Valitse reeniksen yhteissoittotiedosto' });
    showEnsemble();
    if (file && nameKey(file.name) === SESSION_NAME) {
      await joinRoom(file.id);
    } else if (file) {
      roomError = 'Valitse _reenis/sessiot/sessio.json.';
      renderRoom();
    }
  } catch (error) {
    roomError = friendlyError(error);
    showEnsemble();
  }
}

async function openRoomSong() {
  if (room?.role !== 'guest') return;
  const { id } = room.signal.song;
  $('ensemble-dialog').close();
  if (id === 'demo') {
    roomError = 'Avaa yhteissoittoa varten biisi Drivesta.';
    showEnsemble();
    return;
  }
  try { await openSong(library.find(item => item.id === id)?.folder ?? await drive.get(id)); }
  catch (error) {
    roomError = friendlyError(error) + ' Voit avata biisin myös Biisikirjastosta.';
    showEnsemble();
  }
}

function pauseLocal() {
  if (player.playing && !player.countBeat()) {
    updateRepeatCues(timeline.position(player.now()).index);
  }
  player.pause();
  cancelAnimationFrame(frame);
  updateTime();
}

function stopGuestAudio() {
  guestAudio?.controller.abort();
  guestAudio = null;
  guestPlayer.pause();
}

function setGuestTracks(tracks) {
  stopGuestAudio();
  guestMutes = new Map(tracks.map(track => [track, track.mute]));
  for (const track of tracks) track.mute = true;
  guestPlayer.use(tracks);
}

function syncGuestAudio() {
  if (room?.role !== 'guest') return;
  const current = room;
  const { command, run } = current.signal;
  if (roomOffline || loadJob || current.signal.song.id !== song.id || command.mode !== 'play' ||
      !guestPlayer.tracks.some(track => !track.mute) || !projectRoom(current.signal, current.clock.now()).playing) {
    stopGuestAudio();
    return;
  }
  const ctx = guestPlayer.ctx;
  if (!ctx || ctx.state !== 'running') return;
  const key = run + ':' + command.startAt;
  if (guestAudio?.key === key) return;
  stopGuestAudio();
  const controller = new AbortController();
  guestAudio = { key, controller };
  void (async () => {
    if (guestPlayer.rate !== command.rate) {
      const buffers = await stretchTracks(ctx, guestPlayer.tracks, command.rate, controller.signal);
      if (controller.signal.aborted) return;
      guestPlayer.setRate(command.rate, buffers);
    }
    const now = current.clock.now();
    if (!projectRoom(current.signal, now).playing) return;
    guestPlayer.follow(command, ctx.currentTime + (command.startAt - now) / 1000);
  })().catch(error => {
    if (controller.signal.aborted) return;
    stopGuestAudio();
    notify('Yhteissoiton ääni ei käynnistynyt. ' + friendlyError(error));
  });
}

async function publishRoomPause() {
  const current = room;
  if (current?.role !== 'lead') return;
  try { await current.publish({ mode: 'pause', position: player.now(), loop: player.loop }); }
  catch (error) { roomConnectionError(error); }
}

async function scheduleRoomPlay(withCount) {
  const current = room;
  roomBusy = true;
  roomError = '';
  renderRoom();
  renderPracticeControls();
  try {
    const ctx = player.context();
    await resumePlayback(ctx);
    const loop = player.loop;
    const position = loop && (player.position < loop.start || player.position >= loop.end)
      ? loop.start : player.position >= player.duration ? 0 : player.position;
    const command = { mode: 'play', startAt: current.clock.now() + leadTime, position,
      rate: player.rate, loop, count: player.countIn, initial: withCount, between: player.countBetween };
    try {
      await current.publish(command);
      const secondsToStart = (command.startAt - current.clock.now()) / 1000;
      if (secondsToStart <= .15) throw new Error('Aloitussignaali viipyi Drivessa. Käynnistä toisto uudelleen.');
      player.seek(position);
      await player.start(withCount, ctx.currentTime + secondsToStart);
    } catch (error) {
      pauseLocal();
      await publishRoomPause();
      throw error;
    }
  } finally {
    roomBusy = false;
    renderRoom();
    renderPracticeControls();
  }
}

function draw() {
  const canvas = $('wave');
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  const guest = guestView();
  const duration = guest?.duration ?? player.duration;
  const loop = guest ? guest.loop : player.loop;
  const xHead = duration ? w * (guest?.time ?? player.now()) / duration : 0;
  g.fillStyle = waveColors['wave-progress'];
  g.fillRect(0, 0, xHead, h);
  const scale = duration ? w / duration : 0;
  if (loop && scale) {
    const { start, end } = loop;
    g.fillStyle = waveColors['loop-zone'];
    g.fillRect(start * scale, 0, (end - start) * scale, h);
  }
  g.fillStyle = waveColors['wave-line'];
  g.fillRect(0, h / 2, w, 1 * ratio);
  if (waveform.length) {
    const columns = Math.min(waveform.length, Math.floor(width / 3));
    for (let i = 0; i < columns; i++) {
      const x = i * w / columns;
      const height = Math.max(2 * ratio, waveform[Math.floor(i * waveform.length / columns)] * h * .81);
      g.fillStyle = x < xHead ? waveColors['wave-played'] : waveColors['wave-unplayed'];
      g.fillRect(x + 1 * ratio, (h - height) / 2, Math.max(1, w / columns - 1.4 * ratio), height);
    }
  }
  if (duration) {
    const start = guest ? loop?.start ?? null : loopStart;
    const end = guest ? loop?.end ?? null : loopEnd;
    for (const [point, tint] of [[start, 'mint'], [end, 'pink']]) {
      if (point === null) continue;
      g.fillStyle = waveColors[tint];
      g.fillRect(Math.min(w - ratio, point * scale), 0, ratio, h);
    }
    g.fillStyle = waveColors.orange;
    g.fillRect(Math.min(w - 2 * ratio, xHead), 0, 2 * ratio, h);
  }
}

function updateRepeatCues(index) {
  if (repeatPosition === index) return;
  repeatPosition = index;
  for (const [section, marker] of repeatCues) {
    const text = sectionRepeatCue(section, index);
    if (marker.textContent !== text) marker.textContent = text;
  }
}

function updateRepeatLyrics(position) {
  const section = position?.section ?? null;
  const pass = position?.pass ?? 1;
  if (displayedLyricSection === section && displayedLyricPass === pass) return;
  if (displayedLyricSection !== section && displayedLyricPass !== 1) {
    for (const showPass of repeatLyricTracks.get(displayedLyricSection) ?? []) showPass(1);
  }
  for (const showPass of repeatLyricTracks.get(section) ?? []) showPass(pass);
  displayedLyricSection = section;
  displayedLyricPass = pass;
}

function updateTime(force = false, updateRepeats = true) {
  const guest = guestView();
  const time = guest?.time ?? player.now();
  if (player.playing && time >= player.duration) {
    player.pause();
    void publishRoomPause();
    renderPracticeControls();
  }
  const waiting = guest?.waiting ?? (room?.role === 'lead' && player.playing && room.signal?.command.mode === 'play'
    ? Math.max(0, room.signal.command.startAt - room.clock.now()) : 0);
  $('time').textContent = fmt(time);
  $('seek').value = time;
  $('seek').setAttribute('aria-valuetext', fmt(time));
  const { index, progress } = timeline.position(time);
  const bar = timeline?.at(index);
  updateRepeatLyrics(bar ?? (index >= timeline.count ? timeline.at(timeline.count - 1) : null));
  const measure = measures[bar?.source] ?? null;
  if (measure !== activeMeasure || force) {
    activeMeasure?.classList.remove('active');
    activeMeasure?.removeAttribute('aria-current');
    activeMeasure = measure;
    if (activeMeasure) {
      activeMeasure.classList.add('active');
      activeMeasure.setAttribute('aria-current', 'true');
      if (!$('sheet').hidden && !quickForm && $('follow').checked) followElement($('sheet'), activeMeasure);
    }
  }
  const count = waiting ? null : guest ? guest.count : player.countBeat();
  const playing = guest?.playing ?? player.playing;
  if (updateRepeats && playing && !count && !waiting) updateRepeatCues(index);
  const pulse = playing && !count && !waiting
    ? beatPulse(progress * meterBeats(timeline.meterAt(index)), 60).toFixed(3) : '0';
  if (activeMeasure) {
    activeMeasure.style.setProperty('--playhead', progress.toFixed(4));
    activeMeasure.style.setProperty('--beat-pulse', pulse);
  }
  const bars = $('sheet').hidden ? scoreBars.length : timeline.count;
  const status = waiting ? 'Yhteissoitto alkaa ' + Math.ceil(waiting / 1000) + ' s' :
    count ? 'Sisäänlasku ' + count.current + ' / ' + count.total :
    bars ? (index < 0 ? '—' : Math.min(index + 1, bars)) + ' / ' + bars + ' tahtia' : '';
  if ($('bar-status').textContent !== status) $('bar-status').textContent = status;
  if (!$('score-panel').hidden) updateScoreCursor(index, progress, pulse, force);
  const label = player.playing ? 'Tauko' : 'Toista';
  if ($('play').getAttribute('aria-label') !== label || !$('play').firstChild) {
    $('play').replaceChildren(icon(player.playing ? 'pause' : 'play'));
    $('play').setAttribute('aria-label', label);
  }
  draw();
}

function followElement(viewport, item) {
  const bounds = item.getBoundingClientRect();
  const top = bounds.top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  if (top < viewport.scrollTop + 6 || top + bounds.height > viewport.scrollTop + viewport.clientHeight - 32) {
    viewport.scrollTop = Math.max(0, top - 32);
  }
}

function updateScoreCursor(index, progress, pulse, force) {
  const bar = scoreBars[index] ?? null;
  if (activeScoreBar !== bar) {
    activeScoreBar?.group.classList.remove('active');
    activeScoreBar?.caption?.classList.remove('active');
    activeScoreBar?.cursor.setAttribute('visibility', 'hidden');
    activeScoreBar?.group.removeAttribute('aria-current');
    activeScoreBar = bar;
    bar?.group.classList.add('active');
    bar?.caption?.classList.add('active');
    bar?.group.setAttribute('aria-current', 'true');
    bar?.cursor.removeAttribute('visibility');
    force = true;
  }
  if (!bar) return;
  const x = bar.left + progress * bar.travel;
  bar.cursor.setAttribute('x1', x.toFixed(2));
  bar.cursor.setAttribute('x2', x.toFixed(2));
  bar.cursor.style.setProperty('--beat-pulse', pulse);
  if (force && $('follow').checked) followElement($('score-viewport'), bar.system);
}

function setScoreStatus(message = '') {
  $('score-status').hidden = !message;
  $('score-status').textContent = message;
}

function redrawScore() {
  const width = $('score').clientWidth;
  if (!scoreData || !width || $('score-panel').hidden) return;
  const columns = width >= 865 ? 4 : width >= 600 ? 3 : width >= 390 ? 2 : 1;
  if (scoreColumns === columns) return;
  scoreColumns = columns;
  const written = $('score-text').checked ? chart.rows.flatMap(row => (row.bars ?? []).map(bar => ({
    ...bar, words: bar.words.map(word => ({ ...word, chord: viewChord(word.chord) }))
  }))) : [];
  const positions = scoreData.map((_, index) => timeline.at(index));
  const lyrics = written.length ? positions.map(bar => lyricsForPass(written[bar?.source], bar?.pass)) : [];
  scoreBars = renderNotation($('score'), scoreData, song.meter, columns, seekBar, lyrics,
    positions.map(bar => bar?.cue));
  activeScoreBar = null;
  updateTime(true);
}

function refreshScoreTracks() {
  const attached = player.tracks.filter(track => track.midiFile || track.midiId);
  if (!attached.includes(scoreTrack)) scoreTrack = attached[0] ?? null;
  const select = $('score-track');
  select.replaceChildren();
  if (!attached.length) select.append(el('option', '', 'Ei MIDI-raitoja'));
  for (const track of attached) {
    const option = el('option', '', track.name);
    option.value = player.tracks.indexOf(track);
    select.append(option);
  }
  select.disabled = !attached.length;
  if (scoreTrack) select.value = player.tracks.indexOf(scoreTrack);
}

async function loadScore() {
  scoreJob?.abort();
  scoreData = null;
  scoreBars = [];
  scoreColumns = 0;
  activeScoreBar = null;
  $('score').replaceChildren();
  $('score-viewport').scrollTop = 0;
  if (!scoreTrack) {
    setScoreStatus(song.id ? 'Liitä raitaan MIDI-tiedosto mikserin kautta.' : 'Valitse ensin biisi.');
    updateTime(true);
    return;
  }
  const track = scoreTrack;
  const source = track.midiFile ?? track.midiId;
  const job = new AbortController();
  scoreJob = job;
  setScoreStatus('Luetaan MIDI-raitaa…');
  updateTime(true);
  try {
    const cached = parsedMidi.get(track);
    let notes = cached?.source === source ? cached.notes : null;
    if (!notes) {
      const media = track.midiFile ?? await drive.media({ id: source }, job.signal);
      notes = readMidi(await media.arrayBuffer());
      parsedMidi.set(track, { source, notes });
    }
    if (job.signal.aborted) return;
    if (!notes.length) {
      setScoreStatus('MIDI-raidassa ei ole nuotteja.');
      return;
    }
    scoreData = scoreMeasures(notes, song, player.duration, timeline);
    setScoreStatus();
    redrawScore();
  } catch (error) {
    if (!job.signal.aborted) setScoreStatus('Nuotteja ei saatu näkyviin. ' + friendlyError(error));
  }
}

function setMixerView(active) {
  if (active) lockQuickEditing(true);
  document.body.classList.toggle('mixing', active);
  $('mix').setAttribute('aria-pressed', active);
  $('lyrics-view').setAttribute('aria-pressed', !active && $('score-panel').hidden);
  $('score-view').setAttribute('aria-pressed', !active && !$('score-panel').hidden);
  if (!active) requestAnimationFrame(() => { fitSheetTracks(); redrawScore(); });
}

function setSongView(notation) {
  if (notation) closeQuickEdit();
  $('sheet').hidden = notation;
  if (notation) lockQuickEditing(true); else updateQuickAvailability();
  $('score-panel').hidden = !notation;
  $('chart-title').textContent = notation ? 'Nuotit' : 'Sanat ja soinnut';
  setMixerView(false);

  if (notation) {
    refreshScoreTracks();
    void loadScore();
  } else {
    scoreJob?.abort();
    fitSheetTracks();
    updateTime(true);
  }
}

function tick() {
  updateTime();
  if (player.playing || guestView()?.playing) frame = requestAnimationFrame(tick);
}

async function togglePlay(withCount = true) {
  if (editingChart || !player.duration || starting || loadJob || tempoJob || roomBusy || room?.role === 'guest') return;
  if (player.playing) {
    pauseLocal();
    void publishRoomPause();
    renderPracticeControls();
    return;
  }
  const original = song;
  starting = true;
  try {
    configureCountIn();
    if (room?.role === 'lead') await scheduleRoomPlay(withCount);
    else await player.start(withCount);
    if (song !== original) player.pause();
    else if (player.playing) selectedBar = null;
    cancelAnimationFrame(frame);
    tick();
  } catch (error) { notify('Toisto ei käynnistynyt. ' + friendlyError(error)); }
  finally { starting = false; }
}

function seekBar(index) {
  seek(timeline.timeAt(index), index);
}

function seek(time, bar = null) {
  if (editingChart) return;
  if (room?.role === 'guest' || room?.role === 'lead' && (player.playing || roomBusy)) return;
  selectedBar = player.playing ? null : bar;
  if (player.playing && player.loop && (time < player.loop.start || time >= player.loop.end)) {
    player.seek(player.loop.start);
  } else {
    player.seek(time);
  }
  updateRepeatCues(null);
  updateTime(false, false);
}

function applyPerformanceText() {
  for (const kind of performanceTextKinds) {
    const size = performanceTextSizes[kind];
    const input = $('text-size-' + kind);
    input.value = size;
    input.setAttribute('aria-valuetext', size + ' prosenttia');
    $('text-size-' + kind + '-value').textContent = size + ' %';
    document.body.style.setProperty('--performance-' + kind, size / 100);
  }
  fitSheetTracks();
  fitLyricTracks($('score'));
}

function setPerformance(active) {
  if (active) lockQuickEditing(true);
  if (active === document.body.classList.contains('performance')) return;
  setMixerView(false);
  document.body.classList.toggle('performance', active);
  $('performance-text').hidden = !active;
  if (!active) $('performance-text').open = false;
  applyPerformanceText();
  renderTracks();
  updateQuickAvailability();
  $('performance').setAttribute('aria-pressed', active);
  $('performance').firstElementChild.replaceChildren(icon(active ? 'collapse' : 'expand'));
  const label = active ? 'Poistu soittotilasta' : 'Soittotila';
  $('performance-label').textContent = label;
  $('performance').title = label;
  $('performance').setAttribute('aria-label', label);
  updateTime(true);
}

function formatPoint(point) {
  if (point === null) return '—';
  const centiseconds = Math.round(point * 100);
  return fmt(centiseconds / 100) + ',' + String(centiseconds % 100).padStart(2, '0');
}

function renderPracticeControls() {
  const guest = room?.role === 'guest';
  const duration = guestView()?.duration ?? player.duration;
  $('player').hidden = !song.id && !duration;
  $('duration').textContent = fmt(duration);
  $('seek').max = duration;
  const ready = Boolean(player.duration && !loadJob && !roomBusy && !guest && !(room?.role === 'lead' && player.playing));
  $('play').disabled = !player.duration || Boolean(loadJob || tempoJob || roomBusy || guest);
  $('seek').disabled = !ready;
  $('restart').disabled = !ready;
  $('loop-start').disabled = !ready;
  $('loop-end').disabled = !ready;
  $('loop-clear').disabled = !ready || (loopStart === null && loopEnd === null);
  $('loop-start').classList.toggle('marked', loopStart !== null);
  $('loop-end').classList.toggle('marked', loopEnd !== null);
  $('start-value').textContent = loopStart === null && loopEnd !== null ? 'Alku' : formatPoint(loopStart);
  $('end-value').textContent = loopEnd === null && loopStart !== null ? 'Loppu' : formatPoint(loopEnd);
  $('count-in').disabled = !ready;
  $('count-between-label').hidden = !player.loop;
  $('count-between').disabled = !ready || !$('count-in').checked || !player.loop;
  for (const { button, section } of sectionButtons) {
    button.disabled = !ready || sectionLoop(section) === null;
    const pressed = section.row === selectedSection;
    button.setAttribute('aria-pressed', pressed);
    button.title = pressed ? 'Poista osion silmukka' : 'Toista osio silmukassa';
  }
  $('speed').disabled = !ready;
  $('speed-note').classList.toggle('processing', Boolean(tempoJob));
  $('speed-note').textContent = tempoJob ? 'Käsitellään ääntä…' :
    (song.bpm * player.rate).toLocaleString('fi', { maximumFractionDigits: 1 }) + ' BPM';
}

function configureCountIn() {
  const { index } = timeline.position(player.loop?.start ?? player.now());
  const [beats, denominator] = timeline.meterAt(index).split('/').map(Number);
  const interval = 60 / song.bpm * song.unit / denominator;
  const settings = $('count-in').checked ? { interval, duration: interval * beats, beats } : null;
  player.configureCountIn(settings, $('count-between').checked);
}

function countPreferenceChanged() {
  writeLocal(countKey, { start: $('count-in').checked, between: $('count-between').checked });
  configureCountIn();
  renderPracticeControls();
  updateTime();
}

function setPracticeLoop(start, end, range, section = null, position) {
  loopStart = start;
  loopEnd = end;
  selectedSection = section;
  if (position !== undefined) {
    selectedBar = null;
    updateRepeatCues(null);
  }
  player.setLoop(range, position);
  configureCountIn();
  renderPracticeControls();
  updateTime(true, position === undefined);
}

function sectionLoop(section) {
  const start = timeline.timeAt(section.start);
  const end = Math.min(player.duration, timeline.timeAt(section.end));
  return loopRange(start, end, player.duration);
}

function chartPlaybackDuration() {
  return timeline.count ? timeline.timeAt(timeline.count) : 0;
}

function resizePracticeLoop() {
  if (loopEnd !== null) loopEnd = Math.min(loopEnd, player.duration);
  const range = loopRange(loopStart, loopEnd, player.duration);
  if (!range) loopStart = loopEnd = selectedSection = null;
  if (range?.start !== player.loop?.start || range?.end !== player.loop?.end) player.setLoop(range);
}

function sectionButton(section) {
  const button = el('button', 'section-loop', section.heading);
  button.type = 'button';
  button.onclick = () => {
    if (selectedSection === section.row) {
      setPracticeLoop(null, null, null);
      return;
    }
    const range = sectionLoop(section);
    if (range) setPracticeLoop(range.start, range.end, range, section.row, range.start);
  };
  sectionButtons.push({ section, button });
  return button;
}

function setLoopPoint(key) {
  const time = player.now();
  const start = key === 'start' ? time : loopStart;
  let end = loopEnd;
  if (key === 'end') {
    end = selectedBar === null || player.playing
      ? time
      : Math.min(player.duration, timeline.timeAt(selectedBar + 1));
  }
  const range = loopRange(start, end, player.duration);
  if (!range) {
    notify('Silmukan alun ja lopun välillä pitää olla vähintään 0,1 sekuntia.');
    return;
  }
  setPracticeLoop(start, end, range);
}

function resetTrackPlayback(tracks) {
  tempoJob?.abort();
  tempoJob = null;
  resumeAfterTempo = false;
  loopStart = null;
  loopEnd = null;
  selectedBar = null;
  selectedSection = null;
  repeatPosition = null;
  $('speed').value = '1';
  player.use(tracks);
  if (room?.role === 'guest') setGuestTracks(tracks);
}

async function changeTempo(rate) {
  if (!player.duration || loadJob) return;
  resumeAfterTempo ||= player.playing;
  player.pause();
  cancelAnimationFrame(frame);
  tempoJob?.abort();
  const job = new AbortController();
  tempoJob = job;
  $('play').disabled = true;
  renderPracticeControls();
  updateTime();
  try {
    const tracks = player.tracks;
    const buffers = tracks.length ? await stretchTracks(player.context(), tracks, rate, job.signal) : [];
    if (job.signal.aborted) return;
    player.setRate(rate, player.tracks === tracks ? buffers : player.tracks.map(track => buffers[tracks.indexOf(track)]));
  } catch (error) {
    if (job.signal.aborted) return;
    $('speed').value = [...$('speed').options].find(option => Number(option.value) === player.rate).value;
    notify('Toistotempoa ei voitu vaihtaa.');
  } finally {
    if (tempoJob === job) {
      const resume = resumeAfterTempo;
      tempoJob = null;
      resumeAfterTempo = false;
      $('play').disabled = Boolean(loadJob);
      renderPracticeControls();
      if (resume) void togglePlay(false);
    }
  }
}

function renderSheet(resetScroll = true) {
  closeQuickEdit();
  chart = parseChart(song.chart);
  timeline = chartTimeline(chart.rows, song);
  const shift = viewShift();
  viewChord = chordTransposer(song.chart, shift, chordNotation);
  $('transpose').textContent = 'Transponoi' + (shift ? ' ' + (shift > 0 ? '+' : '') + shift : '');
  if (!player.tracks.length && player.duration !== chartPlaybackDuration()) {
    player.setSilentDuration(chartPlaybackDuration());
    if (selectedSection === null) resizePracticeLoop();
  }
  measures = [];
  repeatLyricTracks = new Map();
  displayedLyricSection = null;
  displayedLyricPass = 1;
  activeMeasure = null;
  repeatCues = new Map();
  const columns = chartDisplayColumns(chart.rows, song.barsPerRow);
  const { sections } = timeline;
  if (selectedSection !== null) {
    const section = sections.get(selectedSection);
    const range = section ? sectionLoop(section) : null;
    if (range?.start !== loopStart || range?.end !== loopEnd) {
      loopStart = range?.start ?? null;
      loopEnd = range?.end ?? null;
      if (!range) selectedSection = null;
      player.setLoop(range);
    }
  }
  sectionButtons = [];
  $('score-sections').replaceChildren(...[...sections.values()].map(sectionButton));
  const sheet = $('sheet');
  const scroll = resetScroll ? 0 : sheet.scrollTop;
  sheet.replaceChildren();
  sheet.style.setProperty('--chart-columns', columns);
  if (!chart.count) {
    const message = song.id ? 'Lisää sanat ja soinnut Muokkaa-painikkeella.'
      : drive.connected ? 'Avaa biisi Biisikirjastosta.' : 'Yhdistä Drive avataksesi biisin.';
    sheet.append(el('p', 'empty', message));
  }
  let sectionIndex = -1;
  for (const row of chartDisplayRows(chart.rows, song.barsPerRow)) {
    if (row.section) {
      sectionIndex = row.index;
      const section = sections.get(row.index);
      const heading = el('h3', 'chart-section', section ? undefined : row.section.heading);
      if (section) heading.append(sectionButton(section));
      sheet.append(heading);
      continue;
    }
    const line = el('div', 'chart-line');
    for (const { bar } of row.bars) {
      const button = el('div', 'measure');
      button.tabIndex = 0;
      button.dataset.measure = bar.index;
      measures.push(button);
      const start = timeline.starts[bar.index];
      const meter = timeline.meterAt(start);
      const beats = meterBeats(meter);
      button.dataset.beats = beats;
      if (bar.meter) button.append(el('span', 'measure-meter', meter));
      const label = 'Tahti ' + (start + 1);
      button.setAttribute('role', 'group');
      button.setAttribute('aria-label', label);
      const repeat = timeline.repeatEnds.get(bar.index);
      if (repeat) {
        const cue = el('span', 'measure-repeat', sectionRepeatCue(repeat, repeatPosition));
        cue.title = 'Osio soitetaan yhteensä ' + repeat.passes + ' kertaa';
        button.classList.add('repeat-end');
        button.append(cue);
        repeatCues.set(repeat, cue);
      }
      const go = () => seekBar(start);
      button.onclick = event => {
        if (event.target.closest('form')) return;
        clearTimeout(seekClick);
        if (canQuickEdit() && event.target.closest('.lyric, .chord[data-chord]')) {
          if (event.detail === 1) seekClick = setTimeout(() => { if (button.isConnected) go(); }, 430);
          return;
        }
        go();
      };
      button.onkeydown = event => {
        if (event.target !== button) return;
        if (event.key === 'F2' && canQuickEdit()) {
          event.preventDefault();
          editLyrics();
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          go();
        }
      };
      const text = barLyrics(bar);
      const editLyrics = () => openQuickEdit(button, { type: 'lyrics', bar: bar.index }, formatRepeatLyrics(text, bar.lyricVariants));
      let chordIndex = 0;
      const renderChord = (word, index) => {
        const chord = el('span', 'chord', viewChord(word.chord));
        if (!word.chord) return chord;
        const edit = { type: 'chord', bar: bar.index, chord: index ?? chordIndex++ };
        chord.dataset.chord = '';
        const editChord = () => openQuickEdit(button, edit, word.chord, chord.textContent !== word.chord);
        chord.ondblclick = editChord;
        chord.onkeydown = event => {
          if (!['F2', 'Enter', ' '].includes(event.key) || !canQuickEdit()) return;
          event.preventDefault();
          editChord();
        };
        chord.onpointerdown = event => dragQuickChord(event, chord, button, canQuickEdit,
          target => { void saveQuickEdit({ ...edit, ...target, type: 'move' }); });
        return chord;
      };
      const instrumental = !text.trim();
      const beatChords = bar.lyricVariants || instrumental || bar.lyricTiming || bar.words.some(word => word.beat !== undefined);
      if (beatChords) {
        const symbols = bar.words.filter(word => word.chord);
        if (symbols.length) {
          const track = el('span', 'measure-beat-chords');
          const slots = beats * 4;
          track.dataset.chordSlots = slots;
          let offset = 0;
          const positionedChords = bar.words.flatMap(word => {
            const chord = { ...word, at: offset };
            offset += word.text.length;
            return word.chord ? [chord] : [];
          });
          const chordBar = { text, chords: positionedChords, lyricTiming: bar.lyricTiming };
          for (const [index, word] of symbols.entries()) {
            const beat = bar.lyricVariants ? chordBeatInBar(chordBar, positionedChords[index], index, beats)
              : word.beat ?? chordBeat(word, index, symbols.length, beats);
            const chord = renderChord(word, index);
            chord.dataset.chordSlot = Math.min(slots - 1, (beat - 1) * 4);
            chord.title = chord.textContent;
            track.append(chord);
          }
          button.append(track);
        } else if (!instrumental || bar.lyricVariants) button.classList.add('measure-no-chords');
        button.ondblclick = event => {
          if (!event.target.closest('.chord[data-chord]')) editLyrics();
        };
      }
      if (bar.lyricVariants || bar.lyricTiming?.length) {
        const track = el('div', 'measure-lyric-beats');
        track.dataset.lyricSteps = beats * 4;
        let displayedBar;
        const showPass = pass => {
          const content = lyricsForPass(bar, pass);
          if (content === displayedBar) return;
          displayedBar = content;
          const cells = timedBarGroups(content, beats).filter(group => group.text.trim()).map(group => {
            const cell = el('div', 'measure-lyric-beat');
            cell.dataset.lyricStep = group.step;
            cell.append(el('span', 'lyric', group.text.trimEnd()));
            return cell;
          });
          track.replaceChildren(...cells);
          fitLyricTrack(track);
        };
        showPass(1);
        if (bar.lyricVariants) {
          if (!repeatLyricTracks.has(sectionIndex)) repeatLyricTracks.set(sectionIndex, []);
          repeatLyricTracks.get(sectionIndex).push(showPass);
        }
        button.append(track);
        line.append(button);
        continue;
      }
      if (instrumental && bar.words.some(word => word.chord)) {
        line.append(button);
        continue;
      }
      let lexicalWord;
      for (const word of bar.words.length ? bar.words : [{ chord: '', text: '' }]) {
        if (beatChords && word.chord && !word.text) continue;
        const chord = beatChords ? null : renderChord(word);
        const parts = word.text.match(/\s+|\S+/gu) ?? [''];
        for (const [partIndex, part] of parts.entries()) {
          const lyric = el('span', 'lyric', part);
          if (!beatChords) lyric.ondblclick = editLyrics;
          const pair = el('span', 'chord-word');
          if (!beatChords) pair.append(partIndex ? el('span', 'chord') : chord);
          pair.append(lyric);
          if (/^\s+$/u.test(part)) {
            lexicalWord = null;
            button.append(pair);
          } else {
            if (!lexicalWord) {
              lexicalWord = el('span', 'measure-word');
              button.append(lexicalWord);
            }
            lexicalWord.append(pair);
          }
        }
      }
      line.append(button);
    }
    sheet.append(line);
  }
  const position = timeline.position(guestView()?.time ?? player.now());
  updateRepeatLyrics(timeline.at(Math.min(position.index, timeline.count - 1)));
  fitSheetTracks();
  sheet.scrollTop = scroll;
  updateQuickAvailability();
}

let quickLocked = true;
let lockTimer;
function lockQuickEditing(locked, announce = false) {
  quickLocked = locked;
  clearTimeout(seekClick);
  closeQuickEdit();
  clearTimeout(lockTimer);
  const control = $('quick-lock');
  control.setAttribute('aria-pressed',String(locked));
  control.title = locked ? 'Avaa pikamuokkaus' : 'Lukitse pikamuokkaus';
  const status = $('lock-status');
  status.hidden = !announce;
  if (announce) {
    status.textContent = locked ? 'Pikamuokkaus lukittu' : 'Pikamuokkaus käytössä';
    lockTimer = setTimeout(() => {status.hidden = true;}, 1500);
  }
  updateQuickAvailability();
}
$('quick-lock').onclick = () => {
  if (savingQuick || !canEditSong() || !canEditChart()) return;
  lockQuickEditing(!quickLocked, true);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !quickLocked) lockQuickEditing(true);
});

function canQuickEdit() {
  return !quickLocked && !$('sheet').hidden && !document.body.classList.contains('mixing') && !editingChart && !savingQuick && !document.body.classList.contains('performance') &&
    canEditSong() && canEditChart();
}

function updateQuickAvailability() {
  $('quick-lock').disabled = !canEditSong() || !canEditChart();
  $('quick-lock').hidden = $('sheet').hidden || !song.id || Boolean(room) || Boolean(song.offline);
  const ready = canQuickEdit();
  $('sheet').classList.toggle('quick-available', ready);
  for (const chord of $('sheet').querySelectorAll('[data-chord]')) {
    chord.tabIndex = ready ? 0 : -1;
    if (ready) {
      chord.setAttribute('role', 'button');
      chord.setAttribute('aria-label', 'Muokkaa sointua ' + chord.textContent);
    } else {
      chord.removeAttribute('role');
      chord.removeAttribute('aria-label');
    }
  }
}

function closeQuickEdit() {
  quickForm?.remove();
  quickForm = null;
}

function openQuickEdit(measure, edit, value, transposed = false) {
  if (!canQuickEdit()) return;
  clearTimeout(seekClick);
  closeQuickEdit();
  const form = el('form', 'quick-form');
  const input = el('input');
  input.type = 'text';
  input.value = value;
  input.maxLength = edit.type === 'chord' ? 24 : Math.max(value.length, 1000);
  const label = transposed ? 'Muokkaa sointusivun alkuperäistä sointua' :
    edit.type === 'chord' ? 'Muokkaa sointua' : 'Muokkaa tahdin sanoja';
  input.setAttribute('aria-label', label);
  if (transposed) input.title = label;
  const save = el('button', 'button small primary', 'Tallenna');
  const cancel = el('button', 'icon-button quick-cancel');
  cancel.type = 'button';
  cancel.setAttribute('aria-label', 'Peruuta');
  cancel.append(icon('close'));
  cancel.onclick = () => { closeQuickEdit(); measure.focus(); };
  form.append(input, save, cancel);
  form.onsubmit = event => {
    event.preventDefault();
    void saveQuickEdit(edit, input.value);
  };
  form.onkeydown = event => {
    if (event.key === 'Escape' && !savingQuick) {
      event.preventDefault();
      closeQuickEdit();
      measure.focus();
    }
  };
  quickForm = form;
  measure.append(form);
  input.focus();
  input.select();
}

async function saveQuickEdit(edit, value) {
  if (!canQuickEdit()) return;
  clearTimeout(seekClick);
  const form = quickForm;
  try {
    const chart = quickChartSource(song.chart, edit, value, song.meter);
    if (chart === song.chart && (edit.type === 'move' || !song.folder || songStorage.sheetFile)) {
      closeQuickEdit();
      return;
    }
    savingQuick = true;
    if (form) form.inert = true;
    renderRoom();
    await saveChart(chart, () => {
      renderSheet(false);
      renderPracticeControls();
      if (!$('score-panel').hidden) void loadScore();
      updateTime(true);
    });
  } catch (error) {
    notify(friendlyError(error));
    if (form) form.inert = false;
  } finally {
    savingQuick = false;
    renderRoom();
  }
}

const chartDraftKey = id => 'reenis.chart-draft.v1:' + id;

function renderChartDraftStatus() {
  $('chart-draft-discard').hidden = !chartDraftChanged;
  $('chart-reconnect').hidden = song.id === 'demo' || drive.connected;
  $('chart-draft-status').textContent = !chartDraftChanged ? '' :
    !chartDraftStored ? 'Luonnosta ei voitu tallentaa selaimeen. Pidä editori auki.' :
    chartDraftBase !== song.chart ? 'Paikallinen luonnos on tallessa. Drive-versio on muuttunut.' :
    'Luonnos tallessa tässä selaimessa.';
}

function rememberChartDraft() {
  if (!editingChart) return;
  const rows = visualEditor.draftRows;
  const snapshot = JSON.stringify(rows);
  if (snapshot === chartDraftSnapshot && chartDraftStored) return;
  chartDraftSnapshot = snapshot;
  chartDraftChanged = true;
  try {
    localStorage.setItem(chartDraftKey(song.id), JSON.stringify({ base: chartDraftBase, rows }));
    chartDraftStored = true;
  } catch {
    chartDraftStored = false;
  }
  renderChartDraftStatus();
}

function clearChartDraft() {
  try { localStorage.removeItem(chartDraftKey(song.id)); } catch { /* browser storage is unavailable */ }
}

function setChartEditing(active) {
  if (active) lockQuickEditing(true);
  if (active) {
    if ($('edit').disabled || editingChart || starting || tempoJob) return;
    closeQuickEdit();
    pauseLocal();
    const stored = readLocal(chartDraftKey(song.id));
    const draft = typeof stored?.base === 'string' && Array.isArray(stored.rows) ? stored : null;
    chartDraftBase = draft?.base ?? song.chart;
    visualEditor.open(song.chart, song.meter, song.barsPerRow, draft?.rows);
    chartDraftSnapshot = JSON.stringify(visualEditor.draftRows);
    chartDraftChanged = Boolean(draft);
    chartDraftStored = true;
  } else {
    visualEditor.closeBarMenu?.();
  }
  editingChart = active;
  renderPublishing();
  document.body.classList.toggle('chart-editing', active);
  $('sheet').hidden = active || !$('score-panel').hidden;
  $('chart-edit-sheet').hidden = !active;
  $('chart-edit-controls').hidden = !active;
  $('chart-edit-error').textContent = '';
  $('chart-edit-status').textContent = '';
  for (const id of ['home-button', 'library-button', 'drive-button', 'ensemble-button', 'lyrics-view', 'score-view', 'performance']) {
    $(id).disabled = active;
  }
  const transport = document.querySelector('.player');
  if (transport) transport.inert = active;
  const mixer = document.querySelector('.mixer-panel');
  if (mixer) mixer.inert = active;
  if (active) {
    visualEditor.render();
    renderChartDraftStatus();
    $('chart-save').focus();
  } else {
    renderRoom();
    updateTime(true);
    $('more').focus();
  }
}

async function saveVisualChart() {
  if (!editingChart || savingChart) return;
  savingChart = true;
  $('chart-import').disabled = true;
  $('chart-save').disabled = true;
  $('chart-cancel').disabled = true;
  $('chart-transpose').disabled = true;
  $('chart-edit-sheet').inert = true;
  $('chart-edit-error').textContent = '';
  try {
    const text = visualEditor.source;
    if (chartDraftBase !== song.chart && text !== song.chart &&
        !confirm('Sointusivu on muuttunut Drivessa. Korvataanko sen nykyinen sisältö tällä paikallisella luonnoksella?')) return;
    if (text !== song.chart || song.folder && !songStorage.sheetFile) await saveChart(text);
    clearChartDraft();
    setChartEditing(false);
  } catch (error) {
    $('chart-edit-error').textContent = friendlyError(error);
    renderChartDraftStatus();
  } finally {
    savingChart = false;
    $('chart-import').disabled = $('edit').disabled;
    $('chart-save').disabled = false;
    $('chart-cancel').disabled = false;
    $('chart-transpose').disabled = false;
    $('chart-edit-sheet').inert = false;
  }
}

function canUseFile(file) {
  if (song.offline) return false;
  return file ? file.capabilities?.canEdit !== false && file.isAppAuthorized !== false
    : song.folder?.capabilities?.canAddChildren !== false;
}

function canEditChart() {
  return song.id === 'demo' || canUseFile(songStorage?.sheetFile);
}

function canEditSong() {
  return Boolean(song.id) && !loadJob && !room && !savingQuick && !trackSaving && (song.id === 'demo' ||
    canUseFile(songStorage?.configFile) || canEditChart());
}

function canRenameSong() {
  return song.id === 'demo' || Boolean(song.folder && song.folder.capabilities?.canRename !== false &&
    song.folder.isAppAuthorized !== false);
}

function canEditSettings() {
  return Boolean(song.id) && !loadJob && !room && !savingQuick && !trackSaving &&
    (canRenameSong() || canUseFile(songStorage?.configFile));
}

function canSaveTrack() {
  return Boolean(song.id) && !loadJob && !room && (song.id === 'demo' || canUseFile(songStorage?.configFile));
}

function renderTracks() {
  const performance = document.body.classList.contains('performance');
  const guest = room?.role === 'guest';
  const mixer = guest ? guestPlayer : player;
  const tracks = $('tracks');
  const floating = $('mute-tracks');
  tracks.replaceChildren();
  floating.replaceChildren();
  const editable = canSaveTrack();
  const reorderable = editable && player.tracks.length > 1;
  $('add-track').disabled = !editable || song.folder?.capabilities?.canAddChildren === false;
  if (!performance && !player.tracks.length) tracks.append(el('p', 'empty', 'Ei ladattuja ääniraitoja.'));
  player.tracks.forEach((track, i) => {
    const appearance = trackAppearance(track, i);
    const mute = el('button', 'track-mute');
    mute.type = 'button';
    mute.style.setProperty('--track', appearance.color);
    mute.setAttribute('aria-label', track.name + ': mykistys');
    mute.append(icon(appearance.icon));
    function displayMute() {
      mute.setAttribute('aria-pressed', Boolean(track.mute));
      mute.title = track.name + (track.mute ? ' · Palauta ääni' : ' · Mykistä');
    }
    mute.onclick = () => {
      track.mute = !track.mute;
      displayMute();
      mixer.mix();
      if (!guest) return;
      if (track.mute) syncGuestAudio();
      else void resumePlayback(guestPlayer.context(player.context())).then(syncGuestAudio,
        error => notify('Yhteissoiton ääni ei käynnistynyt. ' + friendlyError(error)));
    };
    displayMute();
    if (performance) {
      floating.append(mute);
      return;
    }

    const row = el('div', 'track');
    row.style.setProperty('--track', appearance.color);
    row.title = track.name + (track.midiId || track.midiFile ? ' · MIDI' : '');
    const name = el('span', 'track-name', track.name);
    const volume = el('div', 'track-volume');
    const slider = el('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = 100;
    slider.value = Math.round(track.volume * 100);
    slider.title = slider.value + ' %';
    slider.setAttribute('aria-label', track.name + ', voimakkuus');
    slider.oninput = () => {
      track.volume = Number(slider.value) / 100;
      slider.title = slider.value + ' %';
      mixer.mix();
    };
    volume.append(slider);
    const edit = el('button', 'icon-button track-edit');
    edit.type = 'button';
    edit.title = 'Muokkaa raitaa ' + track.name;
    edit.setAttribute('aria-label', edit.title);
    edit.disabled = !editable;
    edit.append(icon('edit'));
    edit.onclick = () => openTrackEditor(track);
    row.append(mute, name, volume);
    if (reorderable) attachTrackReorder(row, track, i);
    row.append(edit);
    tracks.append(row);
  });
}

function attachTrackReorder(row, track, index) {
  row.classList.add('reorderable');
  const handle = el('button', 'icon-button track-reorder', '⠿');
  handle.type = 'button';
  handle.draggable = true;
  handle.title = 'Vaihda järjestystä raahaamalla tai nuolinäppäimillä';
  handle.setAttribute('aria-label', 'Siirrä raitaa ' + track.name);
  handle.onclick = () => openTrackEditor(track, 'track-move-up');
  handle.onkeydown = event => {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    void reorderTrack(track, index + (event.key === 'ArrowUp' ? -1 : 1), true);
  };
  function clearDrop() {
    row.classList.remove('drop-before', 'drop-after');
  }
  handle.ondragstart = event => {
    if (trackSaving) return event.preventDefault();
    draggedTrack = track;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', track.name);
  };
  handle.ondragend = () => {
    draggedTrack = null;
    for (const target of $('tracks').children) target.classList.remove('drop-before', 'drop-after');
  };
  const after = event => {
    const rect = row.getBoundingClientRect();
    return event.clientY >= rect.top + rect.height / 2;
  };
  row.ondragover = event => {
    if (!draggedTrack || draggedTrack === track || trackSaving) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const insertAfter = after(event);
    row.classList.toggle('drop-before', !insertAfter);
    row.classList.toggle('drop-after', insertAfter);
  };
  row.ondragleave = event => {
    if (!row.contains(event.relatedTarget)) clearDrop();
  };
  row.ondrop = event => {
    clearDrop();
    if (!draggedTrack || draggedTrack === track || trackSaving) return;
    event.preventDefault();
    const source = draggedTrack;
    draggedTrack = null;
    const destination = index + Number(after(event)) - Number(player.tracks.indexOf(source) < index);
    void reorderTrack(source, destination);
  };
  row.append(handle);
}

async function reorderTrack(track, index, focusHandle = false) {
  const source = player.tracks.indexOf(track);
  if (!canSaveTrack() || busy || editingChart || trackSaving ||
      source < 0 || index === source || index < 0 || index >= player.tracks.length) return;
  const target = song;
  const storage = songStorage;
  const tracks = [...player.tracks];
  tracks.splice(source, 1);
  tracks.splice(index, 0, track);
  trackSaving = true;
  renderRoom();
  try {
    if (target.folder) {
      const files = await drive.children(target.folder);
      const { configFile } = findSongFiles(files);
      await checkConfigFile(drive, configFile, storage.configFile, storage.settings);
      const ids = tracks.map(item => item.id);
      const existing = trackSources(files, {}, storage.settings.trackOrder).map(({ file }) => file.id);
      if (ids.some(id => !existing.includes(id))) throw new Error('Biisin raidat ovat muuttuneet Drivessa. Avaa biisi uudelleen.');
      const settings = { ...storage.settings, trackOrder: moveTrackOrder(existing, ids) };
      storage.configFile = await saveNamedFile(drive, target.id, configFile, SETTINGS, jsonBlob(settings));
      storage.settings = settings;
    }
    if (song !== target || loadJob) return;
    player.reorderTracks(tracks);
    renderTracks();
    refreshScoreTracks();
    if (focusHandle) $('tracks').children[index]?.querySelector('.track-reorder')?.focus();
    if ($('track-editor').open) {
      $('track-error').textContent = '';
      renderTrackEditorOrder(track);
    } else notify('Raitojen järjestys päivitettiin.');
  } catch (error) {
    if ($('track-editor').open) $('track-error').textContent = friendlyError(error);
    else notify(friendlyError(error));
  } finally {
    trackSaving = false;
    renderRoom();
  }
}

function renderPublishing() {
  const draft = isDraftSong(song.folder) && canSeeSongFolder(song.folder, drive.viewerId);
  $('song-draft').hidden = !draft;
  $('publish-song').hidden = !draft;
  $('publish-song').disabled = publishingSong || !drive.connected || Boolean(loadJob || room || editingChart) ||
    !canUseFile(song.folder);
}

async function publishSong() {
  const selected = song;
  if ($('publish-song').disabled || !isDraftSong(selected.folder)) return;
  const token = drive.token;
  publishingSong = true;
  renderPublishing();
  try {
    const [folder, viewer] = await Promise.all([drive.get(selected.id), drive.accountId()]);
    if (drive.token !== token || !canSeeSongFolder(folder, viewer) || !canUseFile(folder)) {
      throw new Error('Luonnosta ei voi julkaista tällä tilillä.');
    }
    const published = isDraftSong(folder)
      ? await drive.setAppProperties(folder.id, { published: 'true', reenisDraftOwner: null })
      : folder;
    const entry = library.find(item => item.id === published.id);
    if (entry) entry.folder = published;
    if (song === selected) song.folder = published;
    renderLibrary();
    renderRoom();
    notify('Biisi julkaistiin bändin kirjastoon.');
  } catch (error) {
    notify(friendlyError(error));
  } finally {
    publishingSong = false;
    renderPublishing();
  }
}

function renderSong() {
  if (!loadJob) setSongLoadStatus();
  $('song-title').textContent = song.id ? song.title : 'Valitse biisi';
  const meta = song.id ? [song.bpm + ' BPM', song.meter] : [];
  if (song.offline) meta.push('Offline');
  $('song-meta').replaceChildren(...meta.map(text => el('span', '', text)));
  $('export').disabled = !song.folder || song.folder.capabilities?.canAddChildren === false;
  $('edit').disabled = !canEditSong() || !canEditChart();
  $('timing').disabled = !canEditSettings();
  renderTracks();
  renderSheet();
  renderPracticeControls();
  renderLibrary();
  renderRoom();
  if (!$('score-panel').hidden) {
    refreshScoreTracks();
    void loadScore();
  } else updateTime(true);
  if (room?.role === 'guest' && room.signal) receiveRoom(room.signal);
}

function renderLibrary() {
  renderPage();
  $('drive-label').textContent = drive.connected ? (root?.name || 'Drive yhdistetty') : 'Yhdistä Drive';
  $('library-label').textContent = root?.name ?? (drive.connected ? 'Google Drive' : 'Demo');
  const term = $('search').value.trim().toLocaleLowerCase('fi');
  const matches = library.filter(entry => canSeeSongFolder(entry.folder, drive.viewerId) &&
    entry.title.toLocaleLowerCase('fi').includes(term));
  $('songs').replaceChildren();
  for (const entry of matches) {
    const button = el('button', 'song-item');
    const logo = el('span');
    logo.append(icon('music'));
    button.append(logo);
    if (isDraftSong(entry.folder)) button.append(el('span', 'draft-tag', 'Luonnos'));
    button.append(el('span', '', entry.title));
    if (entry.id === song.id) button.setAttribute('aria-current', 'page');
    button.onclick = () => {
      $('library').close();
      void openSong(entry.folder);
    };
    $('songs').append(button);
  }
  if (!matches.length) {
    const message = term ? 'Hakua vastaavia biisejä ei löytynyt.'
      : root ? 'Kansiossa ei näy biisejä.' : 'Valitse bändin kansio Drive-asetuksissa.';
    $('songs').append(el('p', 'empty', message));
  }
  const offline = el('button', 'button small', 'Offline-biisit');
  offline.onclick = showOfflineSongs;
  offline.disabled = Boolean(room) || roomBusy;
  $('side-foot').replaceChildren(offline);
  if (root) {
    const button = el('button', 'button small', 'Avaa biisikansio');
    button.onclick = () => { $('library').close(); void pickSong(); };
    $('side-foot').append(button);
    if (song.folder && config.apiKey && config.projectNumber) {
      const files = el('button', 'button small', 'Valitse biisin tiedostot');
      files.onclick = () => { $('library').close(); void pickSongFiles(song.folder); };
      $('side-foot').append(files);
    }
    const link = el('a', '', 'Näytä kansio Drivessa');
    link.href = 'https://drive.google.com/drive/folders/' + encodeURIComponent(root.id);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    $('side-foot').append(link);
  }
}

function renderPage() {
  const home = !song.id && !loadJob;
  const noNetwork = globalThis.navigator?.onLine === false;
  const onLibrary = home && !noNetwork && drive.connected && Boolean(root);
  $('home-drive').hidden = noNetwork;
  $('home-offline').classList.toggle('primary', noNetwork);
  const destination = onLibrary ? $('home-library') : $('library');
  const panel = $('library-panel');
  if (panel.parentElement !== destination) destination.append(panel);
  $('home').hidden = !home;
  $('workspace').hidden = home;
  $('home-intro').hidden = onLibrary;
  $('home-library').hidden = !onLibrary;
  $('library-close').hidden = onLibrary;
  $('library-more').hidden = !onLibrary;
  if (home || loadJob) setMixerView(false);
  if (onLibrary || !home) endIntro();
  $('drive-note').hidden = noNetwork || !config.clientId || drive.connected;
  $('home-drive-label').textContent = drive.connected ? 'Valitse reenis-kansio' :
    readLocal(folderKey)?.id ? 'Yhdistä Drive uudelleen' : 'Yhdistä Drive';
  document.body.classList.toggle('landing', home && !onLibrary);
}

function showSongSelection(selection, tracks = []) {
  if (editingChart) setChartEditing(false);
  loadJob?.abort();
  loadJob = null;
  cancelAnimationFrame(frame);
  song = selection;
  lockQuickEditing(true);
  songStorage = null;
  resetTrackPlayback(tracks);
  waveform = peaksFor(player.tracks, player.duration);
  renderSong();
}

let demoBuffers;
function openDemo(push = false) {
  updateSongUrl(null, { hash: '#demo', push });
  if (!demoBuffers) {
    try { demoBuffers = demoTracks(player.context()); }
    catch { demoBuffers = []; notify('Selain ei tue reenis-soittimen ääntä.'); }
  }
  showSongSelection(demo, demoBuffers);
}

function openHome(push = false) {
  if (room?.role === 'guest') leaveRoom();
  if (document.body.classList.contains('performance')) setPerformance(false);
  updateSongUrl(null, { hash: '', push });
  $('search').value = '';
  showSongSelection(emptySong);
  if (globalThis.navigator?.onLine === false) void showOfflineSongs();
}

async function refreshLibrary() {
  const selected = root;
  if (!selected || !drive.connected) return;
  const token = drive.token;
  const files = await drive.children(selected);
  if (files.some(isDraftSong)) await drive.accountId().catch(() => null);
  if (root !== selected || drive.token !== token) return;
  library = files.filter(file => canSeeSongFolder(file, drive.viewerId))
    .map(folder => ({ id: folder.id, title: songTitle(folder.name), folder }));
  renderLibrary();
}

async function selectedRoot(folder) {
  if (root?.id === folder.id) return refreshLibrary();
  if (song.folder) updateSongUrl(null);
  root = folder;
  importDraft = null;
  library = [];
  writeLocal(folderKey, { id: root.id, key: root.resourceKey || drive.keys.get(root.id) });
  if (location.hash !== '#demo' && !song.offline && !loadJob) showSongSelection(emptySong);
  await refreshLibrary();
}

function setSongLoadStatus(message = '') {
  const status = $('song-load-status');
  status.hidden = !message;
  status.textContent = message;
}

let shellReady = prepareOffline();
const originals = new WeakMap();
let savingOffline = false;

async function saveOfflineCopy() {
  if (savingOffline || !song.folder || isDraftSong(song.folder) || loadJob || editingChart) return;
  const id = song.id;
  const data = cleanSheet(song);
  const tracks = [...player.tracks];
  if (songStorage?.incomplete) return notify('Kaikkia raitoja ei saatu ladattua. Avaa biisi uudelleen ennen tallennusta.');
  if (!drive.connected && tracks.some(track => !originals.has(track.buffer) || (track.midiId && !track.midiFile))) {
    return showDrive('Yhdistä Drive ladataksesi uudet raidat ja MIDI-tiedostot.');
  }
  savingOffline = true;
  const button = $('offline-save');
  button.disabled = true;
  button.textContent = 'Tallennetaan…';
  try {
    if (!await shellReady || !await checkShell(true)) {
      shellReady = prepareOffline();
      throw new Error('Sovellusta ei saatu talteen. Avaa julkaistu Reenis verkossa tavallisessa selainikkunassa ja yritä uudelleen.');
    }
    const copies = [];
    for (const { id, name, fileName, icon, color, buffer, midiId, midiName, midiFile } of tracks) {
      button.textContent = 'Tallennetaan ' + (copies.length + 1) + '/' + tracks.length;
      const audio = originals.get(buffer) ?? await (await drive.media({ id })).blob();
      const midi = midiFile ?? (midiId ? await (await drive.media({ id: midiId })).blob() : null);
      copies.push({ id, name, fileName, icon, color, audio, midiName, midiFile: midi });
    }
    await storeOfflineSong({ id, data, tracks: copies });
    notify(data.title + ' · Offline-kopio valmis (' + copies.length + ' raitaa). Avaa se kohdasta Offline-biisit.');
  } catch (error) {
    notify(error.name === 'QuotaExceededError' ? 'Tallennustila loppui. Poista vanhoja offline-kopioita ja yritä uudelleen.'
      : 'Offline-kopiota ei tallennettu. ' + friendlyError(error));
  } finally {
    savingOffline = false;
    button.textContent = 'Tallenna offline';
    renderRoom();
  }
}

async function showOfflineSongs() {
  if (room || roomBusy || savingChart || savingQuick || trackSaving) return;
  $('library').close();
  const status = $('offline-status');
  const list = $('offline-list');
  list.replaceChildren();
  status.textContent = 'Haetaan kopioita…';
  if (!$('offline').open) $('offline').showModal();
  const catalogue = offlineSongs();
  void showReadiness(false, catalogue);
  try {
    const songs = await catalogue;
    status.textContent = songs.length ? '' : 'Avaa julkaistu biisi Drivesta ja valitse Tallenna offline.';
    for (const { id, title, count, saved } of songs.sort((a,b) => a.title.localeCompare(b.title, 'fi'))) {
      const row = el('div', 'offline-row');
      const open = el('button', 'song-item');
      open.append(el('strong', '', title), el('small', '', count + ' raitaa · ' + new Date(saved).toLocaleString('fi')));
      open.onclick = () => {
        $('offline').close();
        void openOfflineSong(id);
      };
      const remove = el('button', 'button small', 'Poista');
      remove.setAttribute('aria-label', 'Poista offline-kopio ' + title);
      remove.onclick = async () => {
        if (!confirm('Poistetaanko offline-kopio ”' + title + '” tältä laitteelta?')) return;
        try {
          await removeOfflineSong(id);
          if ($('offline').open) await showOfflineSongs();
        } catch { status.textContent = 'Poistaminen epäonnistui.'; }
      };
      row.append(open, remove);
      list.append(row);
    }
  } catch { status.textContent = 'Selain ei sallinut laitteen tallennustilan käyttöä.'; }
}

async function openOfflineSong(id) {
  if (room || roomBusy) return;
  loadJob?.abort();
  const job = loadJob = new AbortController();
  player.pause();
  renderPage();
  renderRoom();
  setSongLoadStatus('Avataan offline-biisiä…');
  try {
    const copy = await offlineSong(id);
    if (!copy) throw new Error('Kopiota ei löytynyt laitteelta.');
    const tracks = [];
    for (const { audio, ...metadata } of copy.tracks) {
      if (job.signal.aborted) return;
      setSongLoadStatus(copy.data.title + ' · ' + (tracks.length + 1) + '/' + copy.tracks.length);
      const buffer = await player.context().decodeAudioData(await audio.arrayBuffer());
      tracks.push(newTrack(metadata.fileName || metadata.name, buffer, metadata));
    }
    if (job.signal.aborted) return;
    updateSongUrl(null, { hash: '' });
    showSongSelection({ ...copy.data, id, offline: true }, tracks);
  } catch (error) {
    if (!job.signal.aborted) notify('Offline-biisiä ei voitu avata. ' + friendlyError(error));
  } finally {
    if (loadJob === job) {
      loadJob = null;
      renderSong();
    }
  }
}

async function openSong(folder) {
  if (!drive.connected) {
    showDrive();
    if (config.clientId && globalThis.google?.accounts?.oauth2) {
      await authorize();
      if (drive.connected && !$('drive-dialog').open && library.some(entry => entry.id === folder.id)) return openSong(folder);
    }
    return;
  }
  if (editingChart) setChartEditing(false);
  loadJob?.abort();
  const job = new AbortController();
  loadJob = job;
  renderPage();
  if (room?.role === 'guest') stopGuestAudio();
  setSongLoadStatus('Ladataan biisiä…');
  player.pause();
  $('play').disabled = true;
  $('edit').disabled = true;
  $('chart-import').disabled = true;
  $('transpose').disabled = true;
  $('export').disabled = true;
  $('add-track').disabled = true;
  renderPracticeControls();
  try {
    const token = drive.token;
    folder = await drive.get(folder.id);
    const viewer = isDraftSong(folder) ? await drive.accountId() : null;
    if (job.signal.aborted || drive.token !== token) return;
    if (!canSeeSongFolder(folder, viewer)) throw new Error('Biisiä ei löytynyt kirjastosta.');
    const title = songTitle(folder.name);
    setSongLoadStatus('Ladataan biisiä ' + title + '…');
    const files = await drive.children(folder);
    if (job.signal.aborted) return;
    const { configFile, sheetFile, lyricsFile } = findSongFiles(files);
    const [settings, chart] = await Promise.all([
      configFile ? drive.media(configFile, job.signal, true).then(response => response.json()) : {},
      lyricsFile ? drive.media(lyricsFile, job.signal, true)
        .then(response => sheetFile ? response.json().then(readReenisChart) : response.text()) : ''
    ]);
    const data = readSongSettings(settings, title, chart);
    const inputs = trackSources(files, data.trackSettings, settings.trackOrder);
    const tracks = new Array(inputs.length);
    let next = 0;
    let completed = 0;
    const showProgress = () => setSongLoadStatus('Ladataan biisiä ' + title + ' · ' + completed + '/' + inputs.length + ' raitaa käsitelty');
    const loadTracks = async () => {
      while (!job.signal.aborted && next < inputs.length) {
        const index = next++;
        const { file, metadata } = inputs[index];
        try {
          const response = await drive.media(file, job.signal);
          const original = await response.blob();
          const bytes = await original.arrayBuffer();
          if (job.signal.aborted) return;
          const buffer = await player.context().decodeAudioData(bytes);
          originals.set(buffer, original);
          tracks[index] = newTrack(file.name, buffer, { ...metadata, id: file.id });
        } catch {
          // Leave the failed track's slot empty so the others keep their order.
        }
        if (job.signal.aborted) return;
        completed++;
        showProgress();
      }
    };
    if (inputs.length) showProgress();
    await Promise.all(Array.from({ length: Math.min(3, inputs.length) }, loadTracks));
    if (job.signal.aborted || drive.token !== token) return;
    const buffers = tracks.filter(Boolean);
    const missing = inputs.filter((_, index) => !tracks[index]).map(({ file }) => file.name);
    lockQuickEditing(true);
    song = { ...data, id: folder.id, folder };
    songStorage = { configFile, sheetFile, lyricsFile, settings, incomplete: missing.length > 0 };
    updateSongUrl(folder);
    resetTrackPlayback(buffers);
    waveform = peaksFor(buffers, player.duration);
    if (!library.some(entry => entry.id === folder.id)) library.push({ id: folder.id, title, folder });
    if (missing.length) notify('Raitoja ei voitu avata: ' + missing.join(', '));
    else if (inputs.some(input => input.midiIssue)) notify('Jokin MIDI-tiedosto puuttuu tai sopivia tiedostoja on useampi. Tarkista nimet tai valitse tiedostot Drivesta.');
  } catch (error) {
    if (!job.signal.aborted) notify(friendlyError(error));
  } finally {
    if (loadJob === job) {
      loadJob = null;
      renderSong();
    }
  }
}

function newTrack(name, buffer, metadata = {}) {
  return { ...metadata, name: typeof metadata.name === 'string' && metadata.name ? metadata.name : fileStem(name),
    buffer, volume: .75, mute: false };
}


function addChoice(target, name, value, label, display, defaultChoice = false) {
  const option = el('label');
  option.title = label;
  const field = el('input');
  field.type = 'radio';
  field.name = name;
  field.value = value;
  field.defaultChecked = defaultChoice;
  field.setAttribute('aria-label', label);
  option.append(field, display);
  $(target).append(option);
}

function mountTrackChoices() {
  for (const [key, label] of Object.entries(trackIcons)) {
    const display = el('span', 'choice');
    display.append(icon(key));
    addChoice('icon-choices', 'instrumentIcon', key, label, display);
  }
  addChoice('color-choices', 'color', '', 'Automaattinen pastelli', el('span', 'choice swatch auto'), true);
  for (const [key, [label, color]] of Object.entries(trackColors)) {
    const display = el('span', 'choice swatch');
    display.style.setProperty('--swatch', color);
    addChoice('color-choices', 'color', key, label, display);
  }
}

function renderTrackEditorOrder(track) {
  const index = player.tracks.indexOf(track);
  $('track-order-actions').hidden = index < 0 || player.tracks.length < 2;
  $('track-move-up').disabled = index <= 0;
  $('track-move-down').disabled = index < 0 || index === player.tracks.length - 1;
  $('track-order-status').textContent = index < 0 ? '' : (index + 1) + ' / ' + player.tracks.length;
}

function openTrackEditor(track = null, focus = null) {
  if (!canSaveTrack() || trackSaving) return;
  trackBeingEdited = track;
  trackDraft = null;
  trackForm.reset();
  trackForm.elements.trackName.value = track?.name ?? '';
  trackForm.elements.instrumentIcon.value = track ? trackAppearance(track, 0).icon : 'music';
  trackForm.elements.color.value = Object.hasOwn(trackColors, track?.color) ? track.color : '';
  trackForm.elements.audio.required = !track;
  $('track-audio-label').textContent = track ? 'Korvaa ääniraita (valinnainen)' : 'Ääniraita';
  const attached = track?.midiId || track?.midiFile;
  $('midi-current').hidden = !attached;
  $('midi-current').textContent = attached ? 'Liitetty MIDI · ' + (track.midiName || track.midiFile?.name || 'MIDI-tiedosto') : '';
  $('midi-remove').hidden = !attached;
  $('track-error').textContent = '';
  $('track-editor-title').textContent = track ? 'Muokkaa raitaa' : 'Lisää raita';
  $('track-remove').hidden = !track;
  renderTrackEditorOrder(track);
  $('track-editor').showModal();
  if (focus) $(focus).focus();
}

async function saveBandTrack(details, audio, midi, track, removeMidi) {
  if (!details.name) throw new Error('Anna raidalle nimi.');
  if (!track && !audio) throw new Error('Valitse äänitiedosto.');
  if (audio && !isAudio({ name: audio.name, mimeType: audio.type })) {
    throw new Error('Valitse ääniraita, esimerkiksi WAV-, MP3-, FLAC- tai M4A-tiedosto.');
  }
  if (midi) {
    const header = new Uint8Array(await midi.slice(0, 14).arrayBuffer());
    if (header.length < 14 || String.fromCharCode(...header.subarray(0, 4)) !== 'MThd') {
      throw new Error('Valitse tavallinen .mid- tai .midi-tiedosto.');
    }
  }
  let buffer = track?.buffer;
  if (audio) {
    try { buffer = await player.context().decodeAudioData(await audio.arrayBuffer()); }
    catch { throw new Error('Ääniraitaa ei voitu avata. Kokeile WAV- tai MP3-versiota.'); }
  }
  if (song.id === 'demo') {
    const midiFile = midi || (removeMidi ? null : track?.midiFile);
    return { ...details, id: track?.id ?? crypto.randomUUID(), buffer, midiFile, midiName: midiFile ? midi?.name || track?.midiName : undefined };
  }
  if (!drive.connected) throw new Error('Yhdistä Drive uudelleen ennen tallentamista.');
  const describe = file => file ? [file.name, file.size, file.lastModified] : null;
  const signature = JSON.stringify([song.id, track?.id, describe(audio), describe(midi)]);
  if (trackDraft?.signature !== signature) trackDraft = { signature, id: crypto.randomUUID() };
  const files = await drive.children(song.folder);
  const { configFile } = findSongFiles(files);
  const audioOnly = track && audio && !midi && !removeMidi &&
    details.name === track.name && details.icon === trackAppearance(track, 0).icon &&
    details.color === (Object.hasOwn(trackColors, track.color) ? track.color : undefined);
  if (!audioOnly) await checkConfigFile(drive, configFile, songStorage.configFile, songStorage.settings);
  async function putPart(type, file, mimeType, name) {
    const existing = files.find(item => item.appProperties?.reenisDraft === trackDraft.id && item.appProperties?.reenisPart === type);
    if (existing) return existing;
    let suffix = 2;
    while (files.some(item => nameKey(item.name) === nameKey(name))) {
      if (type === 'audio') throw new Error('Kansiossa on jo äänitiedosto nimellä ' + name + '.');
      name = fileStem(file.name) + ' (' + suffix++ + ').mid';
    }
    return drive.upload({
      name, parents: [song.id], mimeType, appProperties: { reenisDraft: trackDraft.id, reenisPart: type }
    }, file.slice(0, file.size, mimeType));
  }
  const audioFile = track ? files.find(file => file.id === track.id && file.name === track.fileName)
    : await putPart('audio', audio, audio.type || 'application/octet-stream', audio.name);
  if (!audioFile) throw new Error('Äänitiedosto on siirretty tai nimetty uudelleen Drivessa. Avaa biisi uudelleen.');
  if (track && audio && !canUseFile(audioFile)) {
    throw new Error('Avaa äänitiedosto Google-valitsimessa ja tarkista sen muokkausoikeus.');
  }
  const replaceAudio = () => {
    const mimeType = audio.type || 'application/octet-stream';
    return drive.upload({ mimeType }, audio.slice(0, audio.size, mimeType), audioFile.id);
  };
  if (audioOnly) {
    await replaceAudio();
    return { buffer };
  }
  const midiFile = midi ? await putPart('midi', midi, 'audio/midi', /\.midi?$/i.test(midi.name) ? midi.name : midi.name + '.mid') : null;
  const updated = { ...details };
  if (midiFile) updated.midi = midiFile.name;
  else if (removeMidi) updated.midi = null;

  const tracks = updateTrackSettings(song.trackSettings, audioFile.name, updated);
  const settings = { ...songStorage.settings, tracks };
  let currentConfig = configFile;
  if (audio || midi) {
    currentConfig = findSongFiles(await drive.children(song.folder)).configFile;
    await checkConfigFile(drive, currentConfig, songStorage.configFile, songStorage.settings);
  }
  songStorage.configFile = await saveNamedFile(drive, song.id, currentConfig, SETTINGS, jsonBlob(settings));
  songStorage.settings = settings;
  song.trackSettings = tracks;

  if (track && audio) await replaceAudio();
  const { metadata } = trackSources(
    [...files.filter(file => file.id !== audioFile.id && file.id !== midiFile?.id), audioFile, ...(midiFile ? [midiFile] : [])],
    tracks
  ).find(item => item.file.id === audioFile.id);
  return { ...metadata, id: audioFile.id, buffer };
}

async function removeBandTrack(track) {
  if (song.id === 'demo') return '';
  const files = await drive.children(song.folder);
  const { configFile } = findSongFiles(files);
  await checkConfigFile(drive, configFile, songStorage.configFile, songStorage.settings);
  const audio = files.find(file => file.id === track.id) ?? await drive.get(track.id);
  if (!audio.parents?.includes(song.id) || audio.name !== track.fileName || !isAudio(audio)) {
    throw new Error('Äänitiedosto on siirretty tai nimetty uudelleen Drivessa. Avaa biisi uudelleen.');
  }
  if (!audio.trashed) {
    if (audio.capabilities?.canTrash === false || audio.isAppAuthorized === false) {
      throw new Error('Sinulla ei ole oikeutta siirtää äänitiedostoa roskakoriin. Tarkista sen Drive-oikeudet.');
    }
    await drive.trash(track.id);
  }
  if (!configFile) return '';
  const settings = { ...songStorage.settings };
  const key = nameKey(track.fileName);
  const sharesSettings = files.some(file => file.id !== audio.id && isAudio(file) && nameKey(file.name) === key);
  const tracks = Object.entries(song.trackSettings);
  const remaining = sharesSettings ? tracks : tracks.filter(([name]) => nameKey(name) !== key);
  const ordered = Array.isArray(settings.trackOrder) && settings.trackOrder.includes(track.id);
  if (!ordered && remaining.length === tracks.length) return '';
  if (ordered) settings.trackOrder = settings.trackOrder.filter(id => id !== track.id);
  if (remaining.length < tracks.length) settings.tracks = Object.fromEntries(remaining);
  try {
    const latest = findSongFiles(await drive.children(song.folder)).configFile;
    await checkConfigFile(drive, latest, songStorage.configFile, songStorage.settings);
    songStorage.configFile = await saveNamedFile(drive, song.id, latest, SETTINGS, jsonBlob(settings));
    songStorage.settings = settings;
    song.trackSettings = settings.tracks ?? {};
    return '';
  } catch (error) {
    return 'Äänitiedosto siirrettiin roskakoriin. Raita-asetusten poisto epäonnistui. ' + friendlyError(error);
  }
}

function reloadTracks(tracks, restartAtEnd = false) {
  const rate = Number($('speed').value);
  const wasPlaying = player.playing;
  const position = player.now();
  const wasNearEnd = position >= player.duration;
  tempoJob?.abort();
  tempoJob = null;
  resumeAfterTempo = wasPlaying || resumeAfterTempo;
  cancelAnimationFrame(frame);
  player.use(tracks);
  player.setSilentDuration(chartPlaybackDuration());
  if (!restartAtEnd || !wasNearEnd) player.seek(position);
  resizePracticeLoop();
  waveform = peaksFor(tracks, player.duration);
  if (!player.duration) {
    resumeAfterTempo = false;
    $('speed').value = '1';
  }
  renderSong();
  if (rate !== 1 && player.duration) void changeTempo(rate);
  else if (resumeAfterTempo) {
    resumeAfterTempo = false;
    void togglePlay(false);
  }
}

async function pickSong() {
  if (!drive.connected) return showDrive();
  if (!config.apiKey || !config.projectNumber) return showDrive('Kansion valinta vaatii Picker-selainavaimen ja projektin numeron.');
  try {
    const [item] = await drive.pick(config, { folders: true, parent: root.id, sharedDrive: Boolean(root.driveId) });
    if (!item || item.id === root.id) return;
    const folder = await drive.get(item.id);
    if (nameKey(folder.name) === '_reenis' || !folder.parents?.includes(root.id)) throw new Error('Valitse biisikansio suoraan bändin pääkansion alta.');
    await openSong(folder);
  } catch (error) { notify(friendlyError(error)); }
}

async function pickSongFiles(folder) {
  if (!drive.connected) return showDrive();
  try {
    const picked = await drive.pick(config, { parent: folder.id, sharedDrive: Boolean(folder.driveId) });
    if (picked.length) await openSong(folder);
  } catch (error) { notify(friendlyError(error)); }
}

function updateLayoutFields() {
  const custom = $('layout-custom').checked;
  $('layout-widths').hidden = !custom;
  $('layout-widths').disabled = !custom;
}

function fillEditor(content) {
  const { barsPerRow, ...fields } = cleanSheet(content);
  for (const [name, value] of Object.entries(fields)) editor.elements[name].value = value;
  editor.elements.layoutMode.value = barsPerRow === null ? 'original' : 'custom';
  editor.elements.barsPerRow.value = String(barsPerRow ?? 4);
  updateLayoutFields();
}

function openEditor(mode) {
  editMode = mode;
  const creating = mode === 'create';
  const content = creating ? defaults : song;
  const editableConfig = creating || song.id === 'demo' || canUseFile(songStorage?.configFile);
  editor.reset();
  editor.elements.title.readOnly = !creating && !canRenameSong();
  for (const name of ['bpm', 'meter', 'unit', 'offset']) editor.elements[name].disabled = !editableConfig;
  $('layout-options').disabled = !editableConfig;
  for (const id of ['import-chart', 'import-hint', 'chord', 'bar']) $(id).hidden = !creating;
  fillEditor(content);
  $('editor-title').textContent = creating ? 'Lisää biisi' : 'Biisin asetukset';
  $('editor-submit').textContent = creating ? 'Tallenna luonnos' : 'Tallenna';
  $('editor-error').textContent = '';
  $('file-fields').hidden = !creating;
  $('capture').disabled = creating || !editableConfig || !player.duration;
  $('editor-play').hidden = creating || !player.duration;
  $('editor').showModal();
}

async function createSong(data, audioFiles) {
  const selected = root;
  if (!selected || !drive.connected) throw new Error('Yhdistä Drive ja valitse kansio.');
  if (selected.capabilities?.canAddChildren === false) throw new Error('Tähän kansioon tarvitaan kirjoitusoikeus.');
  if (nameKey(data.title) === '_reenis') throw new Error('Valitse biisille muu nimi kuin _reenis.');
  if (audioFiles.some(file => !isAudio({ name: file.name, mimeType: file.type }))) {
    throw new Error('Valitse ääniraitoja, esimerkiksi WAV-, MP3-, FLAC- tai M4A-tiedostoja.');
  }
  if (new Set(audioFiles.map(file => nameKey(file.name))).size !== audioFiles.length) {
    throw new Error('Anna jokaiselle äänitiedostolle oma nimi.');
  }
  const ownerId = await drive.accountId();
  const verifyTarget = () => {
    if (root !== selected || drive.viewerId !== ownerId) throw new Error('Valitse sama Drive-tili ja kansio, jotta voit jatkaa tuontia.');
  };
  const signature = JSON.stringify([ownerId, selected.id, data.title, audioFiles.map(file => [file.name, file.size, file.lastModified])]);
  let draft = importDraft;
  if (!draft || draft.signature !== signature) {
    draft = { signature, importId: crypto.randomUUID(), buffers: [] };
    importDraft = draft;
  }
  for (const [index, file] of audioFiles.entries()) {
    if (draft.buffers[index]) continue;
    $('editor-submit').textContent = 'Tarkistetaan raita ' + (index + 1) + ' / ' + audioFiles.length;
    try {
      draft.buffers[index] = newTrack(file.name, await player.context().decodeAudioData(await file.arrayBuffer()), { fileName: file.name });
    } catch {
      throw new Error('Selain ei osannut avata raitaa ”' + file.name + '”. Kokeile WAV- tai MP3-versiota.');
    }
  }
  if (!draft.folder) {
    const siblings = await drive.children(selected);
    verifyTarget();
    draft.folder = siblings.find(file => file.appProperties?.reenisImport === draft.importId) ||
      await drive.folder(data.title, selected.id, { reenisState: 'importing', reenisImport: draft.importId,
        published: 'false', reenisDraftOwner: ownerId });
  }
  const known = await drive.children(draft.folder);
  for (const [index, file] of audioFiles.entries()) {
    if (known.some(entry => entry.appProperties?.reenisTrack === String(index))) continue;
    $('editor-submit').textContent = 'Lähetetään raita ' + (index + 1) + ' / ' + audioFiles.length;
    const mime = file.type || 'application/octet-stream';
    verifyTarget();
    const saved = await drive.upload({ name: file.name, parents: [draft.folder.id], mimeType: mime, appProperties: { reenisTrack: String(index) } },
      file.type ? file : file.slice(0, file.size, mime));
    known.push({ ...saved, appProperties: { reenisTrack: String(index) } });
  }
  $('editor-submit').textContent = 'Tallennetaan sanat ja soinnut';
  const settings = songSettings(data);
  const existing = findSongFiles(known);
  verifyTarget();
  const configFile = await saveNamedFile(drive, draft.folder.id, existing.configFile, SETTINGS, jsonBlob(settings));
  verifyTarget();
  const sheetFile = await saveNamedFile(drive, draft.folder.id, existing.sheetFile, SHEET, reenisChartBlob(data.chart));
  for (const [index, track] of draft.buffers.entries()) {
    track.id = known.find(file => file.appProperties?.reenisTrack === String(index))?.id;
  }
  verifyTarget();
  const folder = await drive.setAppProperties(draft.folder.id, { reenisState: 'ready' });
  verifyTarget();
  cancelAnimationFrame(frame);
  lockQuickEditing(true);
  song = { ...data, title: songTitle(folder.name), id: folder.id, folder, trackSettings: {} };
  songStorage = { configFile, sheetFile, lyricsFile: sheetFile, settings };
  updateSongUrl(folder);
  resetTrackPlayback(draft.buffers);
  waveform = peaksFor(player.tracks, player.duration);
  importDraft = null;
  if (!library.some(entry => entry.id === folder.id)) library.push({ id: folder.id, title: songTitle(folder.name), folder });
  renderSong();
  notify('”' + song.title + '” tallennettiin luonnokseksi.');
}

function updateSongName() {
  const entry = library.find(entry => entry.id === song.id);
  if (entry) Object.assign(entry, { title: song.title, folder: song.folder });
  updateSongUrl(song.folder);
}

async function saveChart(chart, refresh = renderSong) {
  if (song.id === 'demo') {
    demo.chart = chart;
    writeLocal(demoKey, cleanSheet(demo));
    refresh();
    notify('Demon muutokset tallennettiin tähän selaimeen.');
    return;
  }
  if (!drive.connected) throw new Error('Yhdistä Drive uudelleen. Teksti on yhä editorissa.');
  const { sheetFile, lyricsFile } = findSongFiles(await drive.children(song.folder));
  await checkSheetFile(drive, sheetFile, songStorage.sheetFile, song.chart);
  if (!sheetFile) checkSongFile(lyricsFile, songStorage.lyricsFile, lyricsFile?.name ?? 'Sanoitus', false);
  const saved = await saveNamedFile(drive, song.id, sheetFile, SHEET, reenisChartBlob(chart));
  songStorage.sheetFile = songStorage.lyricsFile = saved;
  song.chart = chart;
  refresh();
  notify('Sanat ja soinnut tallennettiin Driveen.');
}

async function saveSongSettings(data) {
  const settings = songSettings(data);
  if (song.id === 'demo') {
    Object.assign(demo, settings, { title: data.title });
    writeLocal(demoKey, cleanSheet(demo));
    renderSong();
    notify('Demon asetukset tallennettiin tähän selaimeen.');
    return;
  }
  if (!drive.connected) throw new Error('Yhdistä Drive uudelleen ennen tallentamista.');
  const renamed = data.title !== song.title;
  const changed = Object.entries(settings).some(([key, value]) => song[key] !== value);
  if (!renamed && !changed) return;
  let folder;
  if (renamed) {
    if (nameKey(data.title) === '_reenis') throw new Error('Valitse biisille muu nimi kuin _reenis.');
    if (!canRenameSong()) throw new Error('Tarvitset biisikansion nimen muuttamiseen Drive-oikeuden.');
    folder = await drive.get(song.id);
    if (folder.trashed || (folder.name !== song.folder.name && folder.name !== data.title)) {
      throw new Error('Biisikansio on muuttunut Drivessa. Avaa biisi uudelleen.');
    }
  }
  try {
    if (changed) {
      const { configFile } = findSongFiles(await drive.children(song.folder));
      await checkConfigFile(drive, configFile, songStorage.configFile, songStorage.settings);
      const saved = { ...songStorage.settings, ...settings };
      songStorage.configFile = await saveNamedFile(drive, song.id, configFile, SETTINGS, jsonBlob(saved));
      songStorage.settings = saved;
      Object.assign(song, settings);
    }
    if (renamed) {
      song.folder = folder.name === data.title ? folder : await drive.rename(song.id, data.title);
      song.title = songTitle(song.folder.name);
      updateSongName();
    }
  } finally {
    renderSong();
  }
  notify('Biisin asetukset tallennettiin Driveen.');
}

function showDrive(message = '') {
  if (config.clientId) drive.prepareIdentity().catch(err => { $('drive-error').textContent = friendlyError(err); });
  $('drive-error').textContent = message;
  renderDriveDialog();
  if (!$('drive-dialog').open) $('drive-dialog').showModal();
}

function renderDriveDialog() {
  $('drive-state').textContent = drive.connected
    ? (root ? 'Valittu kansio: ' + root.name : 'Valitse bändin pääkansio tai luo uusi kansio.')
    : config.clientId ? 'Reenis pyytää koko Driven lukuoikeuden ja oikeuden käsitellä sovelluksella avattuja tai luotuja tiedostoja. Valitse bändin kansio yhdistämisen jälkeen.'
      : 'Drive-yhteyttä ei ole määritetty tähän julkaisuun.';
  $('authorize').hidden = drive.connected || !config.clientId;
  $('pick-root').hidden = !drive.connected;
  $('make-root').hidden = !drive.connected;
  $('disconnect').hidden = !drive.connected && !readLocal(folderKey)?.id;
  $('remember-row').hidden = !drive.connected;
  $('remember-device').checked = drive.remember;
}

async function restoreRoot(folderId) {
  const previous = readLocal(folderKey);
  const id = folderId ?? previous?.id;
  if (!id) return;
  if (previous?.key && previous.id === id) drive.keys.set(id, previous.key);
  const token = drive.token;
  try {
    const folder = await drive.get(id);
    if (drive.token !== token) return;
    if (folder?.mimeType !== FOLDER || folder.trashed) throw new Error('Drive-kansiota ei löydy.');
    if (root?.id === folder.id) await refreshLibrary();
    else if (!root) await selectedRoot(folder);
  } catch {
    root = null;
    library = [];
    importDraft = null;
    renderLibrary();
    $('drive-error').textContent = drive.connected
      ? 'Aiempi kansio ei auennut. Valitse se uudelleen Google-valitsimessa.'
      : 'Drive-yhteys vanheni. Yhdistä uudelleen.';
  }
}

async function restoreSongFromUrl() {
  const href = location.href;
  const route = songRouteFromUrl();
  if (!route || song.id || loadJob || !drive.connected) return;
  const token = drive.token;
  try {
    let folder;
    if (route.folderId) {
      if (root?.id !== route.folderId) return;
      const matches = library.filter(entry => songSlug(entry.folder.name) === route.slug);
      if (matches.length > 1 && !route.id) throw new Error('Kansiossa on samalla nimellä useampi biisi. Valitse biisi kirjastosta.');
      folder = (route.id ? library.find(entry => entry.id === route.id) : matches[0])?.folder;
    } else {
      folder = { id: route.id };
    }
    if (token !== drive.token || href !== location.href || song.id || loadJob) return;
    if (!folder) throw new Error('Linkin biisikansiota ei löydy.');
    await openSong(folder);
  } catch (error) {
    if (!song.id && !loadJob && href === location.href) {
      notify('Biisiä ei voitu avata linkistä. ' + friendlyError(error));
    }
  }
}

async function restoreDriveSelection() {
  await restoreRoot(songRouteFromUrl()?.folderId);
  await restoreSongFromUrl();
  renderLibrary();
  renderDriveDialog();
  void openDefaultSession();
}

async function openDefaultSession() {
  const selected = root;
  const eligible = () => selected && selected === root && drive.connected && !song.id && !loadJob &&
    !room && !$('offline').open && !inviteId && !songRouteFromUrl() && location.hash !== '#demo';
  if (!eligible()) return;
  try {
    const active = await activeBandSession(drive, selected);
    if (!active || !eligible() || !library.some(entry => entry.id === active.songId)) return;
    await joinRoom(active.id, eligible);
    if (room?.role === 'guest' && room.id === active.id && !song.id) await openRoomSong();
  } catch {
    // The library stays available if the session file is missing or inaccessible.
  }
}

async function authorize() {
  if (!config.clientId) return;
  if (!globalThis.google?.accounts?.oauth2) {
    try {
      await drive.prepareIdentity();
      $('drive-error').textContent = 'Google on valmis. Paina yhdistämispainiketta uudelleen.';
    } catch (error) { $('drive-error').textContent = friendlyError(error); }
    return;
  }
  try {
    $('drive-error').textContent = '';
    await drive.authorize(config.clientId, !readLocal(folderKey));
    if (isDraftSong(song.folder)) {
      const viewer = await drive.accountId().catch(() => null);
      if (!canSeeSongFolder(song.folder, viewer)) openHome();
    } else if (song.id === 'demo') openHome();
    renderDriveDialog();
    renderLibrary();
    await restoreDriveSelection();
    if (((root || song.folder) && !$('drive-error').textContent) || returnToRoom) {
      $('drive-dialog').close();
      waitingRestore?.();
      if (editingChart) renderChartDraftStatus();
      if (returnToRoom) { returnToRoom = false; showEnsemble(); }
    }
  } catch (error) { $('drive-error').textContent = friendlyError(error); }
}

function setDriveError(error) {
  showDrive(friendlyError(error));
}

function beginImport() {
  if (!drive.connected || !root) return showDrive('Yhdistä Drive ja valitse kansio ennen biisin tuontia.');
  if (root.capabilities?.canAddChildren === false) return notify('Biisin tuonti vaatii kirjoitusoikeuden pääkansioon.');
  openEditor('create');
}

document.querySelectorAll('[data-icon]').forEach(element => element.append(icon(element.dataset.icon)));
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => { if (!busy && !trackSaving) $(button.dataset.close).close(); };
});
$('editor').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
$('track-editor').addEventListener('cancel', event => { if (trackSaving) event.preventDefault(); });
for (const [id, step] of [['track-move-up', -1], ['track-move-down', 1]]) {
  $(id).onclick = () => void reorderTrack(trackBeingEdited, player.tracks.indexOf(trackBeingEdited) + step);
}
$('track-remove').onclick = async () => {
  const track = trackBeingEdited;
  if (!track || !canSaveTrack() || trackSaving) return;
  const message = song.folder
    ? 'Poistetaanko raita ”' + track.name + '” kaikilta? Äänitiedosto siirretään Driven roskakoriin.'
    : 'Poistetaanko raita ”' + track.name + '” demosta?';
  if (!confirm(message)) return;
  trackSaving = true;
  $('track-save').disabled = $('track-remove').disabled = true;
  $('track-error').textContent = '';
  renderRoom();
  try {
    const warning = await removeBandTrack(track);
    reloadTracks(player.tracks.filter(item => item !== track));
    $('track-editor').close();
    notify(warning || 'Raita poistettiin.');
  } catch (error) {
    $('track-error').textContent = friendlyError(error);
  } finally {
    trackSaving = false;
    $('track-save').disabled = $('track-remove').disabled = false;
    renderRoom();
  }
};
mountTrackChoices();
trackForm.elements.audio.onchange = () => {
  const file = trackForm.elements.audio.files[0];
  if (!file || trackForm.elements.trackName.value.trim()) return;
  trackForm.elements.trackName.value = file.name.replace(/\.[^.]+$/, '').slice(0, 90);
  trackForm.elements.instrumentIcon.value = trackAppearance({ name: file.name }, 0).icon;
};
trackForm.onsubmit = async event => {
  event.preventDefault();
  if (trackSaving) return;
  const data = new FormData(trackForm);
  const details = { name: data.get('trackName').trim(), icon: data.get('instrumentIcon'), color: data.get('color') || undefined };
  const audio = trackForm.elements.audio.files[0];
  const midi = trackForm.elements.midi.files[0];
  trackSaving = true;
  $('track-save').disabled = true;
  $('track-error').textContent = '';
  try {
    const updated = await saveBandTrack(details, audio, midi, trackBeingEdited, data.has('removeMidi'));
    if (trackBeingEdited) {
      Object.assign(trackBeingEdited, updated);
      if (audio) reloadTracks(player.tracks);
      else {
        renderTracks();
        if (!$('score-panel').hidden) {
          refreshScoreTracks();
          void loadScore();
        }
      }
    } else reloadTracks([...player.tracks, { volume: .75, mute: false, ...updated }], true);
    if (song.id === 'demo') notify('Demoraidan tiedot säilyvät tämän istunnon ajan.');
    else notify('Raita tallennettiin Driveen.');
    $('track-editor').close();
  } catch (error) { $('track-error').textContent = friendlyError(error); }
  finally {
    trackSaving = false;
    $('track-save').disabled = false;
    renderRoom();
  }
};
$('ensemble-button').onclick = showEnsemble;
$('help-button').onclick = () => $('help-dialog').showModal();
$('ensemble-active').onclick = showEnsemble;
$('ensemble-create').onclick = createRoom;
$('ensemble-drive').onclick = openDriveForRoom;
$('ensemble-join').onclick = async () => {
  const value = $('ensemble-invite').value.trim();
  try {
    const file = !value && root ? await bandSessionFile(drive, root) : null;
    const id = roomId(value) ?? file?.id;
    if (id) await joinRoom(id);
    else {
      roomError = value ? 'Liitä reeniksen yhteissoiton kutsulinkki.'
        : 'Bändin sessiota ei vielä näy. Käytä kutsulinkkiä tai avaa sessio.json Drivesta.';
      renderRoom();
    }
  } catch (error) { roomError = friendlyError(error); renderRoom(); }
};
$('ensemble-pick').onclick = pickRoom;
$('ensemble-song').onclick = openRoomSong;
$('ensemble-end').onclick = closeRoom;
$('ensemble-copy').onclick = async () => {
  const field = $('ensemble-link');
  try { await navigator.clipboard.writeText(field.value); notify('Kutsulinkki kopioitiin.'); }
  catch { field.focus(); field.select(); }
};
$('drive-button').onclick = () => showDrive();
$('home-offline').onclick = showOfflineSongs;
$('offline-save').onclick = saveOfflineCopy;
$('home-drive').onclick = () => {
  if (drive.connected) return $('pick-root').onclick();
  showDrive();
  if (config.clientId && globalThis.google?.accounts?.oauth2) return authorize();
};
$('home-button').onclick = () => openHome(true);
$('home-demo').onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openDemo(true);
};
$('library-button').onclick = () => {
  renderLibrary();
  if ($('home-library').hidden) $('library').showModal();
  else $('search').focus();
  refreshLibrary().catch(error => notify(friendlyError(error)));
};
$('publish-song').onclick = () => void publishSong();
$('new-song').onclick = () => { $('library').close(); beginImport(); };
for (const kind of performanceTextKinds) {
  $('text-size-' + kind).oninput = event => {
    performanceTextSizes[kind] = Number(event.currentTarget.value);
    writeLocal(performanceTextKey, performanceTextSizes);
    applyPerformanceText();
  };
}
$('text-size-reset').onclick = () => {
  for (const kind of performanceTextKinds) performanceTextSizes[kind] = 100;
  writeLocal(performanceTextKey, performanceTextSizes);
  applyPerformanceText();
};
$('performance').onclick = () => setPerformance(!document.body.classList.contains('performance'));
$('lyrics-view').onclick = () => setSongView(false);
$('score-view').onclick = () => setSongView(true);
$('mix').onclick = () => { closeQuickEdit(); setMixerView(true); };
window.matchMedia?.('(min-width: 901px)').addEventListener?.('change', () => setMixerView(false));
$('score-text').checked = readLocal(scoreTextKey) === true;
$('score-text').onchange = event => {
  writeLocal(scoreTextKey, event.target.checked);
  scoreColumns = 0;
  redrawScore();
};
$('score-track').onchange = () => {
  scoreTrack = player.tracks[Number($('score-track').value)];
  void loadScore();
};
$('add-track').onclick = () => openTrackEditor();
$('search').oninput = renderLibrary;
$('edit').onclick = () => {
  setSongView(false);
  setChartEditing(true);
};

const transposeDialog = $('transpose-dialog');
const transposeForm = $('transpose-form');
let transposeDraft = null;

function previewTranspose() {
  const { semitones, notation, sourceNotation } = transposeForm.elements;
  const shift = semitones.valueAsNumber;
  const source = transposeDraft ?? song.chart;
  const result = transposeDraft === null
    ? transposeChart(source, shift, notation.value)
    : transposeChart(source, shift, 'auto', sourceNotation.value);
  const preview = result.examples.map(([before, after]) => before + ' → ' + after);
  $('transpose-preview').textContent = preview.join(' · ');
  const changed = transposeDraft === null
    ? shift !== viewShift() || notation.value !== chordNotation
    : result.chart !== source;
  $('transpose-save').disabled = !semitones.validity.valid || !changed;
  return result.chart;
}

function openTranspose(draft) {
  closeQuickEdit();
  transposeDraft = draft;
  const shared = draft !== null;
  const { semitones, notation, sourceNotation } = transposeForm.elements;
  semitones.value = shared ? 0 : viewShift();
  notation.value = chordNotation;
  sourceNotation.value = 'auto';
  $('transpose-title').textContent = shared ? 'Transponoi sointusivua' : 'Transponoi oma näkymä';
  $('transpose-notation').hidden = shared;
  $('transpose-source-notation').hidden = !shared;
  $('transpose-scope').textContent = shared
    ? 'Muutos tulee sointusivun luonnokseen. Tallenna sointusivu, kun haluat jakaa muutoksen.'
    : 'Siirto muistetaan tälle biisille tässä selaimessa. Sävelnimien valinta koskee omaa näkymää kaikissa biiseissä.';
  $('transpose-save').textContent = shared ? 'Käytä luonnoksessa' : 'Käytä omassa näkymässä';
  previewTranspose();
  transposeDialog.showModal();
}

$('transpose').onclick = () => {
  if (!$('transpose').disabled && !busy && !editingChart) openTranspose(null);
};
$('chart-transpose').onclick = () => {
  if (!editingChart || savingChart) return;
  $('chart-edit-error').textContent = '';
  try { openTranspose(visualEditor.source); }
  catch (error) { $('chart-edit-error').textContent = friendlyError(error); }
};
transposeForm.oninput = previewTranspose;
transposeForm.onsubmit = event => {
  event.preventDefault();
  if (busy || !song.id || !transposeDialog.open) return;
  const source = previewTranspose();
  if ($('transpose-save').disabled) return;
  if (transposeDraft !== null) {
    if (!editingChart || savingChart) return;
    visualEditor.open(source, song.meter, song.barsPerRow);
    visualEditor.render();
  } else {
    const { semitones, notation } = transposeForm.elements;
    const shift = semitones.valueAsNumber;
    chordNotation = notation.value;
    viewShifts.set(song.id, shift);
    writeLocal(shiftKey(song.id), shift);
    writeLocal(notationKey, chordNotation);
    renderSheet(false);
    renderPracticeControls();
    scoreColumns = 0;
    redrawScore();
    updateTime(true);
  }
  transposeDraft = null;
  transposeDialog.close();
};

$('chart-import').onclick = () => {
  if (!editingChart || savingChart || $('chart-import').disabled) return;
  closeQuickEdit();
  $('chart-import-text').value = '';
  $('chart-import-error').textContent = '';
  const replacing = Boolean(song.chart.trim()) || chartDraftChanged;
  $('chart-import-replace').hidden = !replacing;
  $('chart-import-save').textContent = 'Tuo editoriin';
  $('chart-import-dialog').showModal();
};
$('chart-import-form').onsubmit = event => {
  event.preventDefault();
  if (!editingChart || savingChart || busy) return;
  const source = $('chart-import-text').value.trim();
  try {
    if (!parseChart(source).count) throw new Error('Lisää vähintään yksi tahti.');
    visualEditor.open(source, song.meter, song.barsPerRow);
    visualEditor.render();
    rememberChartDraft();
    $('chart-import-dialog').close();
  } catch (error) {
    $('chart-import-error').textContent = friendlyError(error);
  }
};
$('timing').onclick = () => { if (canEditSettings()) openEditor('edit'); };
$('chart-save').onclick = saveVisualChart;
$('chart-cancel').onclick = () => {
  if (chartDraftStored || confirm('Luonnosta ei ole saatu tallennettua selaimeen. Suljetaanko silti?')) setChartEditing(false);
};
$('chart-draft-discard').onclick = () => {
  if (savingChart || !confirm('Hylätäänkö tämän biisin paikallinen sointusivuluonnos?')) return;
  clearChartDraft();
  setChartEditing(false);
};
$('chart-reconnect').onclick = () => showDrive();
$('chart-cycle').onclick = () => {
  if (!savingChart) visualEditor.setChordCycle(visualEditor.cycle === null);
};
$('chart-cycle-apply').onclick = () => { if (!savingChart) visualEditor.applyChordCycle(); };
$('play').onclick = () => togglePlay();
$('restart').onclick = () => seek(player.loop?.start ?? 0);
$('loop-start').onclick = () => setLoopPoint('start');
$('loop-end').onclick = () => setLoopPoint('end');
$('loop-clear').onclick = () => setPracticeLoop(null, null, null);
const countPreference = readLocal(countKey);
$('count-in').checked = countPreference?.start === true;
$('count-between').checked = countPreference?.between === true;
$('count-in').onchange = countPreferenceChanged;
$('count-between').onchange = countPreferenceChanged;
$('speed').replaceChildren(...playbackRates.map(rate => {
  const option = el('option', '', Math.round(rate * 100) + ' %');
  option.value = String(rate);
  return option;
}));
$('speed').onchange = event => changeTempo(Number(event.target.value));
$('seek').oninput = event => seek(Number(event.target.value));
$('follow').onchange = () => updateTime(true);
$('master').oninput = event => {
  const value = Number(event.target.value) / 100;
  player.setMaster(value);
  guestPlayer.setMaster(value);
  $('master-value').textContent = event.target.value + ' %';
};
$('capture').onclick = () => {
  editor.elements.offset.value = player.now().toFixed(3);
};
$('editor-play').onclick = () => togglePlay();
$('chord').onclick = () => {
  const text = editor.elements.chart;
  const at = text.selectionStart;
  text.setRangeText('[Am]', at, at, 'end');
  text.focus();
  text.setSelectionRange(at + 1, at + 3);
};
$('bar').onclick = () => {
  const text = editor.elements.chart;
  text.setRangeText(' | ', text.selectionStart, text.selectionEnd, 'end');
  text.focus();
};
for (const id of ['layout-original', 'layout-custom']) $(id).onchange = updateLayoutFields;
editor.onsubmit = async event => {
  event.preventDefault();
  if (busy || (editMode === 'edit' && !canEditSettings())) return;
  const form = Object.fromEntries(new FormData(editor));
  const data = { ...cleanSheet(editMode === 'create' ? defaults : song), ...form };
  if (form.layoutMode === 'original') data.barsPerRow = null;
  else if (form.layoutMode === 'custom') data.barsPerRow = Number(form.barsPerRow);
  const submit = $('editor-submit');
  busy = true;
  submit.disabled = true;
  $('editor-error').textContent = '';
  try {
    const sheet = readSheet({
      title: data.title.trim(), bpm: Number(data.bpm), meter: data.meter,
      unit: Number(data.unit), offset: Number(data.offset), barsPerRow: data.barsPerRow, chart: data.chart
    });
    if (!sheet.title) throw new Error('Anna biisille nimi.');
    if (editMode === 'create') await createSong(sheet, [...editor.elements.audio.files]);
    else await saveSongSettings(sheet);
    $('editor').close();
  } catch (error) {
    $('editor-error').textContent = friendlyError(error);
    if (!drive.connected && (editMode === 'create' || song.id !== 'demo')) {
      const savedData = cleanSheet({
        ...data, bpm: Number(data.bpm), unit: Number(data.unit), offset: Number(data.offset)
      });
      const target = song.id;
      const mode = editMode;
      waitingRestore = () => {
        waitingRestore = null;
        if (mode === 'edit' && song.id !== target) {
          notify('Avaa sama biisi uudelleen ja liitä talteen kopioitu teksti editoriin.');
          window.prompt('Kopioi muokkaamasi teksti talteen', savedData.chart);
          return;
        }
        $('editor').showModal();
        fillEditor(savedData);
      };
      $('editor').close();
      showDrive('Drive-yhteys vanheni. Yhdistä uudelleen jatkaaksesi muokkausta.');
    }
  } finally {
    busy = false;
    submit.disabled = false;
    submit.textContent = editMode === 'create' ? 'Tallenna Driveen' : 'Tallenna';
  }
};

$('authorize').onclick = () => authorize();

$('pick-root').onclick = async () => {
  if (!config.apiKey || !config.projectNumber) {
    $('drive-error').textContent = 'Drive-tiedostovalitsinta ei ole määritetty tähän julkaisuun.';
    return;
  }
  $('drive-dialog').close();
  try {
    const [item] = await drive.pick(config, { folders: true });
    if (!item) return showDrive();
    await selectedRoot(await drive.get(item.id));
    await restoreSongFromUrl();
    void openDefaultSession();
    notify('Drive-kansio yhdistetty.');
  } catch (error) { setDriveError(error); }
};

$('make-root').onclick = async function () {
  this.disabled = true;
  try {
    await selectedRoot(await drive.folder('reenis'));
    $('drive-dialog').close();
    notify('reenis-kansio luotiin Driveen. Voit jakaa sen bändille Drivessa.');
  } catch (error) { setDriveError(error); }
  finally { this.disabled = false; }
};

$('remember-device').onchange = event => {
  try { drive.rememberDevice(event.target.checked); }
  catch {
    $('drive-error').textContent = 'Selain ei sallinut istunnon tallentamista.';
    renderDriveDialog();
  }
};
$('disconnect').onclick = () => {
  drive.disconnect();
  writeLocal(folderKey, null);
  root = null;
  library = [];
  importDraft = null;
  waitingRestore = null;
  openHome();
  renderDriveDialog();
};

$('export').onclick = async function () {
  if (!drive.connected) return showDrive('Yhdistä Drive uudelleen ennen vientiä.');
  const selected = song;
  this.disabled = true;
  try {
    const doc = await drive.exportDocs(selected.title, selected.id, docsRtf(selected));
    notify('Google Docs luotiin biisikansioon.', 'https://docs.google.com/document/d/' + encodeURIComponent(doc.id) + '/edit', 'Avaa asiakirja');
  } catch (error) { notify(friendlyError(error)); }
  finally { this.disabled = !song.folder || song.folder.capabilities?.canAddChildren === false; }
};

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  const guest = room?.role === 'guest';
  const current = guest ? guestPlayer : player;
  const ctx = current.ctx;
  if (!current.playing || !ctx || !['interrupted', 'suspended'].includes(ctx.state)) return;
  try {
    await resumePlayback(ctx);
    if (guest && room?.role === 'guest') {
      stopGuestAudio();
      syncGuestAudio();
    }
  } catch {
    notify(guest ? 'Avaa raita uudelleen mikseristä.' : 'Ääni keskeytyi. Pysäytä toisto ja paina Toista uudelleen.');
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') &&
      document.body.classList.contains('performance')) {
    if ($('performance-text').open) {
      $('performance-text').open = false;
      $('performance-text').querySelector('summary').focus();
      return;
    }
    setPerformance(false);
    $('performance').focus();
    return;
  }
  if (editingChart || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.repeat || document.querySelector('dialog[open]') ||
      event.target.closest('button, input, textarea, select, a, [contenteditable]')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    seek(player.now() + (event.key === 'ArrowLeft' ? -5 : 5));
  }
});
new ResizeObserver(draw).observe($('wave'));
function fitSheetTracks() {
  const sheet = $('sheet');
  fitChordTracks(sheet);
  fitLyricTracks(sheet);
}

new ResizeObserver(fitSheetTracks).observe($('sheet'));
new ResizeObserver(() => {
  redrawScore();
  fitLyricTracks($('score'));
}).observe($('score'));
// The menu is available both on the library home and inside a song.
function showOptions(libraryOnly) {
  $('options').classList.toggle('library-options', libraryOnly);
  if (!$('menu').open) $('menu').showModal();
}
$('more').onclick = () => showOptions(false);
$('library-more').onclick = () => showOptions(true);
$('menu').addEventListener('click', event => {
  if (event.target === $('menu') || event.target.closest('#options button')) $('menu').close();
}, true);

// A single pass leaves the coloured waveform behind the wordmark.
const rhythm = $('rhythm');
const hero = $('home-intro');
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
function runIntro(){
  hero.classList.remove('paused');
  hero.classList.add('running');
  rhythm.setAttribute('aria-label','Pysäytä animaatio');
}
function endIntro(){
  hero.classList.remove('running','paused');
  rhythm.setAttribute('aria-label','Toista animaatio uudelleen');
}
function motionSetting(){
  rhythm.disabled = Boolean(reduced?.matches);
  if(rhythm.disabled) endIntro();
}
motionSetting();
reduced?.addEventListener?.('change',motionSetting);
if(!rhythm.disabled)runIntro();
rhythm.addEventListener('animationend',e=>{
  if(e.animationName==='across')endIntro();
});
rhythm.onclick=()=>{
  if (!hero.classList.contains('running')) return runIntro();
  rhythm.setAttribute('aria-label',hero.classList.toggle('paused')?'Jatka animaatiota':'Pysäytä animaatio');
};
$('home-demo').addEventListener('click',endIntro);

function setupInstallation() {
  const display = window.matchMedia?.('(display-mode: standalone)');
  const buttons = [$('install-home'), $('install-menu')];
  let pending;
  let installed = false;
  function refresh() {
    const hide = installed || display?.matches || globalThis.navigator?.standalone === true;
    for (const button of buttons) button.hidden = Boolean(hide);
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    pending = null;
    refresh();
    notify('Avaa reenis nyt laitteen omasta kuvakkeesta ja tallenna offline-biisit siellä.');
  });
  display?.addEventListener?.('change', refresh);
  async function install() {
    if (pending) {
      const prompt = pending;
      pending = null;
      try {
        await prompt.prompt();
        return;
      } catch { /* Fall back to the browser's own install menu. */ }
    }
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('install-instructions').textContent = apple
      ? 'Avaa reenis Safarissa. Valitse Jaa → Lisää Koti-valikkoon. Jos näet valinnan Avaa verkkoappina, ota se käyttöön ja napauta Lisää.'
      : /Android/.test(navigator.userAgent)
        ? 'Avaa reenis Chromessa. Valitse ⋮ → Lisää aloitusnäyttöön tai Asenna ja luo pikakuvake ja valitse Asenna.'
        : 'Avaa selaimen valikko ja valitse Asenna sovellus tai Asenna sivu sovelluksena. Macin Safarissa valitse Arkisto → Lisää Dockiin.';
    $('install').showModal();
  }
  for (const button of buttons) button.onclick = install;
  refresh();
}

let checkNumber = 0;
async function showReadiness(repair = false, catalogue) {
  const number = ++checkNumber;
  const label = $('shell-status');
  const button = $('check-offline');
  button.disabled = true;
  label.textContent = 'Tarkistetaan offline-valmiutta…';
  delete label.dataset.ready;
  try {
    if (repair) shellReady = prepareOffline();
    const [available, songs] = await Promise.all([shellReady, catalogue ?? offlineSongs()]);
    const ready = available && await checkShell(repair && navigator.onLine !== false);
    if (number !== checkNumber) return;
    label.dataset.ready = String(ready);
    label.textContent = ready
      ? 'Valmis offline-käyttöön · ' + songs.length + (songs.length === 1 ? ' biisi' : ' biisiä')
      : 'Offline-käynnistystä ei voitu varmistaa. Tarkista uudelleen verkossa.';
  } catch {
    if (number === checkNumber) label.textContent = 'Laitteen tallennustilaa ei voitu tarkistaa.';
  } finally {
    if (number === checkNumber) button.disabled = false;
  }
}
$('check-offline').onclick = () => showReadiness(true);
globalThis.navigator?.serviceWorker?.addEventListener?.('controllerchange', () => {
  if ($('offline').open) void showReadiness();
});
setupInstallation();

const offlineStart = globalThis.navigator?.onLine === false || document.documentElement.dataset.offlineStart === 'true';
const connected = drive.restoreAuthorization(config.clientId);
if (config.clientId && !offlineStart) void drive.prepareIdentity().catch(() => {});
if (location.hash === '#demo') openDemo();
else showSongSelection(emptySong);
if (location.hash === '#nuotit') setSongView(true);
inviteId = roomId(new URLSearchParams(location.hash.slice(1)).get('yhteissoitto') ?? '');
if (offlineStart) {
  if (!song.id) void showOfflineSongs();
} else if (connected) {
  void restoreDriveSelection().then(() => {
    if (inviteId) showEnsemble();
  });
} else if (inviteId) showEnsemble();

window.addEventListener('offline', () => {
  if (song.id || loadJob || room || editingChart || document.querySelector('dialog[open]')) return;
  renderPage();
  void showOfflineSongs();
});

window.addEventListener('online', () => {
  shellReady = prepareOffline();
  if (!song.id && !loadJob) renderPage();
  if ($('offline').open) void showReadiness(true);
  if (config.clientId) void drive.prepareIdentity().catch(() => {});
  if (drive.connected && !song.id && !loadJob && !room && !$('offline').open) void restoreDriveSelection();
});

$('offline').addEventListener('close', () => {
  // A local song click starts loading before the dialog's close event fires.
  if (navigator.onLine !== false && drive.connected && !root && !song.id && !loadJob && !room) {
    void restoreDriveSelection();
  }
});

window.addEventListener('popstate', () => {
  if (room?.role === 'lead' || savingChart || savingQuick || trackSaving) return;
  if (room?.role === 'guest') leaveRoom();
  if (document.body.classList.contains('performance')) setPerformance(false);
  if (location.hash === '#demo') openDemo();
  else {
    showSongSelection(emptySong);
    if (globalThis.navigator?.onLine === false) void showOfflineSongs();
    else if (drive.connected) void restoreDriveSelection();
  }
});
