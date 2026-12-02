'use strict';

function createGoogleDriveBackupController(deps = {}) {
  const { window, document, journalState, JOURNAL_FORMAT, JOURNAL_FORMAT_VERSION, journalValidateEnvelope } = deps;
  const Blob = deps.Blob || globalThis.Blob;
  const Date = deps.Date || globalThis.Date;
  const Promise = deps.Promise || globalThis.Promise;
  const fetch = deps.fetch || (window && typeof window.fetch === 'function' ? window.fetch.bind(window) : globalThis.fetch);
  const google = deps.google || (window && window.google);
  const gapi = deps.gapi || (window && window.gapi);
  if (!window || !document || typeof document.getElementById !== 'function' ||
      !journalState || typeof journalValidateEnvelope !== 'function' ||
      typeof JOURNAL_FORMAT !== 'string' || !Number.isFinite(JOURNAL_FORMAT_VERSION) ||
      typeof Blob !== 'function' || !Date || typeof Date.now !== 'function' ||
      typeof Promise !== 'function' || typeof fetch !== 'function') {
    throw new TypeError('Google Drive backup dependencies incomplete');
  }
  // @ca-compat-body:start
const GOOGLE_DRIVE_API_KEY = 'AIzaSyDULTclB5ACFehuM6QoLalTel7DR474MzY';
    const GOOGLE_DRIVE_CLIENT_ID = '452578511597-3kp9rg1irmjrp3192t181j5l5pkql1a5.apps.googleusercontent.com';
    const GOOGLE_DRIVE_APP_ID = '452578511597';
    const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
    const DRIVE_FOLDER_STORAGE_KEY = 'cryptoAnalyst.googleDriveBackupFolder.v1';
    let driveTokenClient = null;
    let driveTokenResolver = null;
    let drivePickerReady = false;
    let driveHasGranted = false;
    let driveAccessToken = null;
    let driveSelectedFolder = null;

    function driveSetStatus(message, kind = '') {
      const el = document.getElementById('driveBackupStatus');
      if (!el) return;
      el.textContent = message;
      el.className = 'journal-status' + (kind ? ' ' + kind : '');
    }

    function driveRenderFolder() {
      const el = document.getElementById('driveSelectedFolder');
      const upload = document.getElementById('driveUploadBackupBtn');
      if (el) el.textContent = driveSelectedFolder
        ? 'Выбрана папка: ' + driveSelectedFolder.name
        : 'Папка не выбрана';
      if (upload) upload.disabled = !driveSelectedFolder;
    }

    function driveInitialize() {
      try {
        const saved = JSON.parse(window.localStorage.getItem(DRIVE_FOLDER_STORAGE_KEY) || 'null');
        if (saved && typeof saved.id === 'string' && typeof saved.name === 'string') driveSelectedFolder = saved;
      } catch (_) { driveSelectedFolder = null; }
      driveRenderFolder();
      if (!window.google || !google.accounts || !google.accounts.oauth2 || !window.gapi) {
        driveSetStatus('Библиотеки Google не загрузились. Проверьте соединение и обновите страницу.', 'error');
        return;
      }
      driveTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_DRIVE_CLIENT_ID,
        scope: GOOGLE_DRIVE_SCOPE,
        callback: (response) => {
          if (response && response.error) {
            if (driveTokenResolver) driveTokenResolver.reject(new Error(response.error_description || response.error));
          } else if (response && response.access_token) {
            driveAccessToken = response.access_token;
            driveHasGranted = true;
            if (driveTokenResolver) driveTokenResolver.resolve(driveAccessToken);
          } else if (driveTokenResolver) {
            driveTokenResolver.reject(new Error('Google не вернул токен доступа.'));
          }
          driveTokenResolver = null;
        }
      });
      gapi.load('picker', () => {
        drivePickerReady = true;
        driveSetStatus('Google Drive готов. Выберите папку для резервных копий.', 'success');
      });
    }

    function driveGetAccessToken() {
      if (!driveTokenClient) return Promise.reject(new Error('Google OAuth ещё не инициализирован.'));
      return new Promise((resolve, reject) => {
        driveTokenResolver = { resolve, reject };
        try {
          driveTokenClient.requestAccessToken({ prompt: driveHasGranted ? '' : 'consent' });
        } catch (error) {
          driveTokenResolver = null;
          reject(error);
        }
      });
    }

    async function driveChooseFolder() {
      if (!drivePickerReady) throw new Error('Google Picker ещё загружается. Подождите несколько секунд.');
      const token = await driveGetAccessToken();
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS);
      view.setSelectFolderEnabled(true);
      view.setIncludeFolders(true);
      const picker = new google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(token)
        .setDeveloperKey(GOOGLE_DRIVE_API_KEY)
        .setAppId(GOOGLE_DRIVE_APP_ID)
        .setCallback((data) => {
          if (data.action !== google.picker.Action.PICKED) return;
          const doc = data.docs && data.docs[0];
          if (!doc || !doc.id) {
            driveSetStatus('Google Picker не вернул выбранную папку.', 'error');
            return;
          }
          driveSelectedFolder = { id: doc.id, name: doc.name || 'Папка Google Drive' };
          try { window.localStorage.setItem(DRIVE_FOLDER_STORAGE_KEY, JSON.stringify(driveSelectedFolder)); }
          catch (_) { driveSetStatus('Папка выбрана, но браузер не сохранил её выбор. Выберите папку повторно при следующем запуске.', 'error'); }
          driveRenderFolder();
          driveSetStatus('Папка выбрана. Можно загрузить резервную копию.', 'success');
        })
        .build();
      picker.setVisible(true);
    }

    function driveBuildJournalSnapshot() {
      if (journalState.readOnly) throw new Error('Журнал недоступен для безопасного экспорта: обнаружена ошибка чтения.');
      const envelope = {
        format: JOURNAL_FORMAT,
        formatVersion: JOURNAL_FORMAT_VERSION,
        exportedAt: new Date().toISOString(),
        observations: journalState.envelope.observations,
        followups: journalState.envelope.followups,
        actualTrades: journalState.envelope.actualTrades
      };
      journalValidateEnvelope(envelope);
      return envelope;
    }

    async function driveUploadBackup() {
      if (!driveSelectedFolder) throw new Error('Сначала выберите папку Google Drive.');
      const token = await driveGetAccessToken();
      const envelope = driveBuildJournalSnapshot();
      const json = JSON.stringify(envelope, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = 'crypto-analyst-journal-' + stamp + '.json';
      const metadata = { name: filename, mimeType: 'application/json', parents: [driveSelectedFolder.id] };
      const boundary = 'crypto_analyst_drive_' + Date.now();
      const body = new Blob([
        '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
        JSON.stringify(metadata) + '\r\n',
        '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n',
        blob,
        '\r\n--' + boundary + '--'
      ], { type: 'multipart/related; boundary=' + boundary });
      driveSetStatus('Загрузка резервной копии в Google Drive…');
      const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error && result.error.message ? result.error.message : 'Google Drive вернул HTTP ' + response.status);
      const count = envelope.observations.length + envelope.followups.length + envelope.actualTrades.length;
      driveSetStatus('Резервная копия загружена: ' + result.name + ' · записей: ' + count + ' · размер: ' + (result.size || blob.size) + ' байт. Локальный журнал не изменён.', 'success');
    }
  // @ca-compat-body:end
  let attached = false;
  let chooseButton = null;
  let uploadButton = null;
  const onChoose = async () => {
    const button = document.getElementById('driveChooseFolderBtn');
    button.disabled = true;
    try { await driveChooseFolder(); }
    catch (error) { driveSetStatus('Не удалось открыть Google Picker: ' + (error && error.message ? error.message : String(error)), 'error'); }
    finally { button.disabled = false; }
  };
  const onUpload = async () => {
    const button = document.getElementById('driveUploadBackupBtn');
    button.disabled = true;
    try { await driveUploadBackup(); }
    catch (error) { driveSetStatus('Загрузка не выполнена: ' + (error && error.message ? error.message : String(error)), 'error'); }
    finally { button.disabled = !driveSelectedFolder; }
  };
  function attach() {
    if (attached) return false;
    chooseButton = document.getElementById('driveChooseFolderBtn');
    uploadButton = document.getElementById('driveUploadBackupBtn');
    if (!chooseButton || !uploadButton || typeof chooseButton.addEventListener !== 'function' || typeof uploadButton.addEventListener !== 'function') {
      throw new TypeError('Google Drive backup controls are required');
    }
    chooseButton.addEventListener('click', onChoose);
    uploadButton.addEventListener('click', onUpload);
    attached = true;
    driveInitialize();
    return true;
  }
  function detach() {
    if (!attached) return false;
    chooseButton.removeEventListener('click', onChoose);
    uploadButton.removeEventListener('click', onUpload);
    attached = false;
    chooseButton = null;
    uploadButton = null;
    return true;
  }
  return Object.freeze({
    attach, detach, initialize: driveInitialize, chooseFolder: driveChooseFolder,
    uploadBackup: driveUploadBackup, buildJournalSnapshot: driveBuildJournalSnapshot,
    setStatus: driveSetStatus, isFolderSelected: () => Boolean(driveSelectedFolder),
    getSelectedFolder: () => driveSelectedFolder ? { id: driveSelectedFolder.id, name: driveSelectedFolder.name } : null
  });
}

module.exports = { createGoogleDriveBackupController };
