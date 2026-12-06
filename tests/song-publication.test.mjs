import assert from 'node:assert/strict';
import test from 'node:test';
import { Drive, FOLDER } from '../dist/drive.mjs';
import { canSeeSongFolder, isDraftSong } from '../dist/song-files.mjs';

const folder = { name: 'Uusi biisi', mimeType: FOLDER };

test('only the author sees a ready draft and old folders are published by default', () => {
  const draft = { ...folder, appProperties: { published: 'false', reenisDraftOwner: 'author' } };
  assert.equal(isDraftSong(draft), true);
  assert.equal(canSeeSongFolder(draft, 'author'), true);
  assert.equal(canSeeSongFolder(draft, 'bandmate'), false);
  assert.equal(canSeeSongFolder(draft, null), false);
  assert.equal(canSeeSongFolder({ ...draft, appProperties: { ...draft.appProperties, reenisState: 'importing' } }, 'author'), false);
  assert.equal(canSeeSongFolder({ ...draft, appProperties: { published: 'true' } }, 'bandmate'), true);
  assert.equal(canSeeSongFolder(folder, null), true);
  assert.equal(canSeeSongFolder({ ...folder, name: '_reenis' }, 'author'), false);
  assert.equal(canSeeSongFolder({ ...folder, trashed: true }, 'author'), false);
});

test('the Drive identity query is cached only for the current access token', async () => {
  const drive = new Drive();
  drive.expires = Date.now() + 60_000;
  drive.token = 'first';
  let requests = 0;
  drive.request = async (path, params) => {
    assert.equal(path, '/about');
    assert.deepEqual(params, { fields: 'user(permissionId)' });
    requests++;
    return Response.json({ user: { permissionId: drive.token + '-viewer' } });
  };
  assert.deepEqual(await Promise.all([drive.accountId(), drive.accountId()]), ['first-viewer', 'first-viewer']);
  assert.equal(drive.viewerId, 'first-viewer');
  assert.equal(requests, 1);
  drive.token = 'second';
  assert.equal(drive.viewerId, null);
  assert.equal(await drive.accountId(), 'second-viewer');
  assert.equal(requests, 2);
  drive.disconnect();
  assert.equal(drive.viewerId, null);
  await assert.rejects(drive.accountId());
});
