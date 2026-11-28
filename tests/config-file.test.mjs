import assert from 'node:assert/strict';
import test from 'node:test';
import { checkConfigFile, jsonBlob, updateTrackSettings } from '../dist/song-files.mjs';

test('accepts the last saved config despite a different Drive version and JSON key order', async () => {
  const saved = {
    bpm: 120,
    tracks: updateTrackSettings({ 'Kitara.wav': { midi: 'Kitara.mid', name: 'Kitara' } },
      'Basso.wav', { name: 'Basso', icon: 'bass', color: undefined })
  };
  const content = { tracks: { 'Basso.wav': { icon: 'bass', name: 'Basso' },
    'Kitara.wav': { name: 'Kitara', midi: 'Kitara.mid' } }, bpm: 120 };
  const previous = { id: 'config', version: '5' };
  const listed = { id: 'config', version: '4' };
  const drive = { async media(file, signal, fresh) {
    assert.equal(file, listed);
    assert.equal(fresh, true);
    return new Response(jsonBlob(content));
  } };
  await checkConfigFile(drive, listed, previous, saved);
});

test('rejects changed config content, file replacement and loss of write access', async () => {
  const previous = { id: 'config', version: '5' };
  const drive = { async media() { return new Response(jsonBlob({ bpm: 125 })); } };
  await assert.rejects(checkConfigFile(drive, previous, previous, { bpm: 120 }), /on muuttunut Drivessa/);
  await assert.rejects(checkConfigFile(drive, { id: 'other' }, previous, {}), /on lisätty, siirretty tai poistettu/);
  await assert.rejects(checkConfigFile(drive, { ...previous, capabilities: { canEdit: false } }, previous, {}),
    /tarkista sen muokkausoikeus/);
});
