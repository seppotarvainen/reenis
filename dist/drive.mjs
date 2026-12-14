const FILE = 'https://www.googleapis.com/auth/drive.file';
const READ = 'https://www.googleapis.com/auth/drive.readonly';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER = 'application/vnd.google-apps.folder';
const DOC = 'application/vnd.google-apps.document';
const authorizationKey = 'reenis.drive-session.v1';
const fields = 'id,name,mimeType,parents,driveId,webViewLink,resourceKey,isAppAuthorized,version,modifiedTime,trashed,appProperties,capabilities(canAddChildren,canEdit,canTrash,canRename)';

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('Googlen kirjasto ei latautunut. Tarkista selainasetukset ja yritä uudelleen.'));
    };
    document.head.append(script);
  });
}

export class Drive {
  constructor() {
    this.keys = new Map();
  }

  prepareIdentity() {
    if (!this.identityReady) {
      this.identityReady = loadScript('https://accounts.google.com/gsi/client').catch(error => {
        this.identityReady = null;
        throw error;
      });
    }
    return this.identityReady;
  }

  get connected() {
    return Boolean(this.token && Date.now() < this.expires);
  }

  get viewerId() {
    return this.connected && this.account?.token === this.token ? this.account.id : null;
  }

  async accountId() {
    if (!this.connected) throw new Error('Yhdistä Google Drive uudelleen.');
    if (this.account?.token === this.token) return this.account.promise;
    const account = { token: this.token, id: null };
    this.account = account;
    account.promise = this.request('/about', { fields: 'user(permissionId)' }, { cache: 'no-store' })
      .then(response => response.json())
      .then(({ user }) => {
        if (this.token !== account.token || typeof user?.permissionId !== 'string' || !user.permissionId) {
          throw new Error('Google-tiliä ei voitu tunnistaa.');
        }
        account.id = user.permissionId;
        return account.id;
      })
      .catch(error => {
        if (this.account === account) this.account = null;
        throw error;
      });
    return account.promise;
  }

  get deviceKey() {
    return authorizationKey + ':' + this.clientId;
  }

  get remember() {
    try { return localStorage.getItem(this.deviceKey + ':remember') === 'yes'; }
    catch { return false; }
  }

  rememberDevice(enabled) {
    if (enabled) localStorage.setItem(this.deviceKey + ':remember', 'yes');
    else localStorage.removeItem(this.deviceKey + ':remember');
    localStorage.removeItem(this.deviceKey);
    this.saveAuthorization();
  }

  saveAuthorization() {
    const value = JSON.stringify({ clientId: this.clientId, token: this.token,
      expires: this.expires, canReadAll: this.canReadAll });
    if (this.remember) {
      localStorage.setItem(this.deviceKey, value);
      sessionStorage.removeItem(authorizationKey);
      const key = this.deviceKey;
      setTimeout(() => {
        try { if (localStorage.getItem(key) === value) localStorage.removeItem(key); } catch {}
      }, Math.max(0, this.expires - Date.now())).unref?.();
    } else sessionStorage.setItem(authorizationKey, value);
  }

  restoreAuthorization(clientId) {
    this.clientId = clientId;
    if (!clientId) return false;
    try {
      const storage = this.remember ? localStorage : sessionStorage;
      const key = this.remember ? this.deviceKey : authorizationKey;
      const saved = JSON.parse(storage.getItem(key));
      if (!saved || saved.clientId !== clientId || typeof saved.token !== 'string' ||
          !saved.token || saved.canReadAll !== true || !Number.isFinite(saved.expires) || saved.expires <= Date.now()) {
        storage.removeItem(key);
        return false;
      }
      this.token = saved.token;
      this.expires = saved.expires;
      this.canReadAll = true;
      if (this.remember) this.saveAuthorization();
      return true;
    } catch { return false; }
  }

  authorize(clientId, chooseAccount = false) {
    if (this.authorizing) return this.authorizing;
    if (!globalThis.google?.accounts?.oauth2) {
      return Promise.reject(new Error('Google latautuu. Yritä hetken kuluttua uudelleen.'));
    }
    const oauth = google.accounts.oauth2;
    this.authorizing = new Promise((resolve, reject) => {
      oauth.initTokenClient({
        client_id: clientId,
        scope: FILE + ' ' + READ,
        include_granted_scopes: true,
        callback: response => {
          if (response.error || !response.access_token || !(Number(response.expires_in) > 15) ||
              !oauth.hasGrantedAllScopes(response, FILE, READ)) {
            reject(new Error(response.error_description || 'Hyväksy molemmat Drive-luvat, jotta Reenis voi lukea myös jaetun kansion raidat.'));
            return;
          }
          this.token = response.access_token;
          this.expires = Date.now() + Math.max(0, Number(response.expires_in) - 15) * 1000;
          this.clientId = clientId;
          this.canReadAll = true;
          try { this.saveAuthorization(); } catch { /* Allow in-memory use. */ }
          resolve();
        },
        error_callback: () => reject(new Error('Google-yhteyttä ei avattu. Salli ponnahdusikkuna ja yritä uudelleen.'))
      }).requestAccessToken({ prompt: chooseAccount ? 'select_account' : '' });
    }).finally(() => { this.authorizing = null; });
    return this.authorizing;
  }

  disconnect(forget = true) {
    try {
      if (forget || JSON.parse(localStorage.getItem(this.deviceKey))?.token === this.token) {
        localStorage.removeItem(this.deviceKey);
      }
      if (forget) localStorage.removeItem(this.deviceKey + ':remember');
    } catch { /* Storage may be unavailable. */ }
    this.token = null;
    this.expires = 0;
    this.canReadAll = false;
    this.keys.clear();
    this.account = null;
    try { sessionStorage.removeItem(authorizationKey); } catch { /* Storage may be unavailable. */ }
  }

  preparePicker() {
    if (!this.pickerReady) {
      this.pickerReady = (async () => {
        if (!globalThis.gapi) await loadScript('https://apis.google.com/js/api.js');
        await new Promise((resolve, reject) => {
          const failure = () => reject(new Error('Google-valitsin ei latautunut.'));
          gapi.load('picker', { callback: resolve, onerror: failure, timeout: 10000, ontimeout: failure });
        });
      })().catch(error => {
        this.pickerReady = null;
        throw error;
      });
    }
    return this.pickerReady;
  }

  async pick(config, { folders = false, parent, sharedDrive = false, title, mimeTypes } = {}) {
    if (!this.connected) throw new Error('Yhdistä Google-tili uudelleen.');
    await this.preparePicker();
    const p = google.picker;
    const view = new p.DocsView(p.ViewId.DOCS).setMode(p.DocsViewMode.LIST).setIncludeFolders(true);
    if (sharedDrive) view.setEnableDrives(true);
    if (parent) view.setParent(parent);
    if (folders) view.setSelectFolderEnabled(true).setMimeTypes(FOLDER);
    else if (mimeTypes) view.setMimeTypes(mimeTypes);
    return new Promise(resolve => {
      const builder = new p.PickerBuilder()
        .addView(view)
        .setOAuthToken(this.token)
        .setDeveloperKey(config.apiKey)
        .setAppId(config.projectNumber)
        .setOrigin(location.origin)
        .setTitle(title ?? (folders ? 'Valitse Drive-kansio' : 'Valitse biisin raidat, MIDI-tiedostot, sheet tai asetukset'))
        .setCallback(result => {
          if (result.action === p.Action.CANCEL) resolve([]);
          if (result.action !== p.Action.PICKED) return;
          for (const doc of result.docs) {
            if (doc.resourceKey) this.keys.set(doc.id, doc.resourceKey);
          }
          resolve(result.docs);
        });
      if (folders && !parent) {
        builder.addView(new p.DocsView(p.ViewId.DOCS).setMode(p.DocsViewMode.LIST)
          .setEnableDrives(true).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(FOLDER));
      }
      if (!folders) builder.enableFeature(p.Feature.MULTISELECT_ENABLED);
      builder.build().setVisible(true);
    });
  }

  async request(path, params = {}, options = {}, base = API) {
    if (!this.connected) throw new Error('Google-yhteys vanheni. Yhdistä Drive uudelleen.');
    const url = new URL(base + path);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) url.searchParams.set(key, value);
    });
    const headers = new Headers(options.headers);
    const token = this.token;
    headers.set('Authorization', 'Bearer ' + token);
    if (this.keys.size) {
      headers.set('X-Goog-Drive-Resource-Keys', [...this.keys].map(([id, key]) => id + '/' + key).join(','));
    }
    const response = await fetch(url, { ...options, headers });
    if (!response.ok) {
      const message = (await response.json().catch(() => null))?.error?.message;
      if (response.status === 401 && token === this.token) this.disconnect(false);
      if (response.status === 403) throw new Error('Google Drive ei sallinut toimintoa. Tarkista kansion ja tiedoston oikeudet. ' + (message || ''));
      if (response.status === 404) throw new Error('Drive-tiedostoa ei löydy tai sitä ei ole avattu reenikselle.');
      throw new Error(message || 'Google Drive vastasi virheellä (' + response.status + ').');
    }
    return response;
  }

  async get(id) {
    const file = await (await this.request('/files/' + id, { fields, supportsAllDrives: true }, { cache: 'no-store' })).json();
    if (file.resourceKey) this.keys.set(file.id, file.resourceKey);
    return file;
  }

  async children(folder) {
    const files = [];
    let pageToken;
    do {
      const page = await (await this.request('/files', {
        q: "'" + folder.id + "' in parents and trashed = false",
        fields: 'nextPageToken,files(' + fields + ')', pageSize: 100,
        orderBy: 'name_natural', supportsAllDrives: true, includeItemsFromAllDrives: true,
        corpora: folder.driveId && this.canReadAll ? 'drive' : 'user',
        driveId: this.canReadAll ? folder.driveId : undefined, pageToken
      }, { cache: 'no-store' })).json();
      for (const file of page.files ?? []) {
        if (file.resourceKey) this.keys.set(file.id, file.resourceKey);
        files.push(file);
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  async media(file, signal, fresh = false) {
    return this.request('/files/' + file.id, { alt: 'media', supportsAllDrives: true }, { signal, cache: fresh ? 'no-store' : 'no-cache' });
  }

  async folder(name, parent, appProperties) {
    return (await this.request('/files', { fields, supportsAllDrives: true }, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: parent ? [parent] : undefined, appProperties })
    })).json();
  }

  async setAppProperties(file, appProperties) {
    return (await this.request('/files/' + file, { fields, supportsAllDrives: true }, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties })
    })).json();
  }

  async rename(file, name) {
    return (await this.request('/files/' + file, { fields, supportsAllDrives: true }, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name })
    })).json();
  }

  async trash(file) {
    await this.request('/files/' + file, { fields: 'id,trashed', supportsAllDrives: true }, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true })
    });
  }

  async upload(meta, blob, id, signal) {
    const path = id ? '/files/' + id : '/files';
    const method = id ? 'PATCH' : 'POST';
    const params = { fields, supportsAllDrives: true };
    if (blob.size > 5 * 1024 * 1024) {
      const session = await this.request(path, { ...params, uploadType: 'resumable' }, {
        method, signal, headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': blob.type, 'X-Upload-Content-Length': String(blob.size) },
        body: JSON.stringify(meta)
      }, UPLOAD);
      const location = session.headers.get('Location');
      if (!location) throw new Error('Drive ei avannut latausistuntoa.');
      const url = new URL(location);
      if (url.origin !== new URL(UPLOAD).origin) throw new Error('Google palautti tuntemattoman latausosoitteen.');
      const response = await fetch(url, { method: 'PUT', signal, body: blob, headers: { 'Content-Type': blob.type } });
      if (!response.ok) throw new Error('Ääniraidan lähetys epäonnistui (' + response.status + ').');
      return response.json();
    }
    const boundary = 'reenis-' + crypto.randomUUID();
    const body = new Blob([
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(meta), '\r\n--' + boundary + '\r\nContent-Type: ' + blob.type + '\r\n\r\n',
      blob, '\r\n--' + boundary + '--\r\n'
    ], { type: 'multipart/related; boundary=' + boundary });
    return (await this.request(path, { ...params, uploadType: 'multipart' }, { method, body, signal }, UPLOAD)).json();
  }

  exportDocs(title, parent, rtf) {
    return this.upload({ name: title + ' – sanat ja soinnut', mimeType: DOC, parents: [parent] },
      new Blob([rtf], { type: 'application/rtf' }));
  }
}

export function isAudio(file) {
  if (/^audio\/(?:x-)?midi$/i.test(file.mimeType ?? '') || /\.midi?$/i.test(file.name)) return false;
  return file.mimeType?.startsWith('audio/') || /\.(wav|mp3|m4a|flac|ogg|aac|aiff?|opus|webm)$/i.test(file.name);
}
