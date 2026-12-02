'use strict';

// Owns the cloud-upload lifecycle, consent and account scoping. Authentication
// remains in the host; local journal data is never deleted or mutated here.
function createJournalCloudSyncController(deps = {}) {
  const {
    document, window, journalState, journalClone, journalValidateEnvelope,
    JournalCloudPush, cloudReceipts, getClient, getDatabase
  } = deps;
  const Date = deps.Date || globalThis.Date;
  if (!document || typeof document.getElementById !== 'function' ||
      !window || typeof window.confirm !== 'function' ||
      typeof window.setTimeout !== 'function' || typeof window.clearTimeout !== 'function' ||
      !journalState || !journalState.envelope ||
      typeof journalClone !== 'function' || typeof journalValidateEnvelope !== 'function' ||
      !JournalCloudPush || typeof JournalCloudPush.push !== 'function' ||
      typeof getClient !== 'function' || typeof getDatabase !== 'function' ||
      !Date || typeof Date.now !== 'function') {
    throw new TypeError('JOURNAL_CLOUD_SYNC_DEPS');
  }

  let owner = null;
  let busy = false;
  let timer = null;
  let consent = null;
  let pending = false;

  function setStatus(message, kind = '') {
    const el = document.getElementById('cloudPushStatus');
    if (el) {
      el.textContent = message;
      el.className = 'journal-status' + (kind ? ' ' + kind : '');
    }
  }

  function renderButtons() {
    const push = document.getElementById('cloudPushBtn');
    const pause = document.getElementById('cloudPauseBtn');
    if (push) push.disabled = !owner || busy;
    if (pause) pause.disabled = !consent;
  }

  function setOwner(nextOwner) {
    const normalized = typeof nextOwner === 'string' && nextOwner.length ? nextOwner : null;
    if (normalized !== owner) {
      consent = null;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      setStatus(normalized
        ? 'Нажмите «Сохранить журнал в Supabase», чтобы включить автоотправку на эту сессию.'
        : 'Войдите для облачной отправки.');
    }
    owner = normalized;
    renderButtons();
    return owner;
  }

  function schedule(delay = 1500) {
    if (!owner || consent !== owner) return false;
    if (busy) {
      pending = true;
      return false;
    }
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      run(false);
    }, delay);
    return true;
  }

  async function run(manual) {
    const client = getClient();
    if (busy || !client || !owner) return false;
    const runOwner = owner;
    if (!journalState.ready) {
      setStatus('Дождитесь чтения локального архива.');
      return false;
    }
    if (journalState.readOnly) {
      setStatus('Локальный журнал повреждён; отправка заблокирована.', 'error');
      return false;
    }
    if (manual) {
      if (consent !== runOwner && !window.confirm('Разрешить отправку существующих и новых записей локального журнала в текущий облачный аккаунт?')) return false;
      consent = runOwner;
    }
    if (consent !== runOwner) return false;

    busy = true;
    pending = false;
    renderButtons();
    try {
      const guard = async () => {
        if (consent !== runOwner || owner !== runOwner) throw Error('Отправка остановлена или аккаунт сменился');
        const activeClient = getClient();
        if (!activeClient) throw Error('Сессия изменена');
        const { data, error } = await activeClient.auth.getSession();
        if (error || data?.session?.user?.id !== runOwner) throw Error('Сессия изменена');
      };
      journalValidateEnvelope(journalState.envelope);
      const snapshot = journalClone(journalState.envelope);
      const database = getDatabase();
      const receipts = database && window.crypto?.subtle ? cloudReceipts : null;
      const result = await JournalCloudPush.push(client, snapshot, runOwner, guard, (n, total) => {
        setStatus('Подтверждено сервером: ' + n + '/' + total);
      }, receipts);
      if (owner === runOwner && consent === runOwner) {
        setStatus('Отправка подтверждена · локальных записей: ' + result.confirmed + '/' + result.total +
          ' · всего в облаке: ' + result.cloudCount + ' · ' + new Date().toLocaleString('ru-RU'), 'success');
      }
      return result;
    } catch (error) {
      setStatus('Отправка не завершена: ' + (error?.message || String(error)) + '. Локальные данные не удалены.', 'error');
      return false;
    } finally {
      busy = false;
      renderButtons();
      if (pending) {
        pending = false;
        schedule();
      }
    }
  }

  function pause() {
    consent = null;
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    renderButtons();
    setStatus('Автоотправка остановлена. Локальные данные сохранены.');
  }

  function getState() {
    return Object.freeze({ owner, consent, busy, pending, scheduled: timer !== null });
  }

  return Object.freeze({ setStatus, renderButtons, setOwner, schedule, run, pause, getState });
}

module.exports = { createJournalCloudSyncController };
