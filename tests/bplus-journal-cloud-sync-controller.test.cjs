'use strict';
const assert = require('node:assert/strict');
const { createJournalCloudSyncController } = require('../src/app/journal/journal-cloud-sync-controller.cjs');

function setup({ ready = true, readOnly = false, confirm = true, receiptsAvailable = true } = {}) {
  const elements = new Map(['cloudPushStatus', 'cloudPushBtn', 'cloudPauseBtn'].map(id => [id, { textContent: '', className: '', disabled: false }]));
  const timers = new Map();
  let nextTimer = 0;
  const window = {
    confirm: () => confirm,
    crypto: receiptsAvailable ? { subtle: {} } : {},
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }
  };
  const document = { getElementById: id => elements.get(id) || null };
  const state = { ready, readOnly, envelope: { observations: [{ id: 'observation-1' }], followups: [], actualTrades: [] } };
  let sessionOwner = 'user-1';
  const client = { auth: { async getSession() { return { data: { session: { user: { id: sessionOwner } } }, error: null }; } } };
  const pushes = [];
  const receipts = { marker: 'receipts' };
  const database = receiptsAvailable ? { marker: 'indexeddb' } : null;
  const JournalCloudPush = {
    async push(clientArg, snapshot, owner, guard, progress, receiptArg) {
      pushes.push({ client: clientArg, snapshot, owner, receiptArg });
      await guard();
      progress(1, 1);
      return { confirmed: 1, total: 1, cloudCount: 1 };
    }
  };
  const controller = createJournalCloudSyncController({
    document, window, journalState: state,
    journalClone: value => JSON.parse(JSON.stringify(value)),
    journalValidateEnvelope: value => { if (!value || !Array.isArray(value.observations)) throw Error('invalid envelope'); },
    JournalCloudPush, cloudReceipts: receipts, getClient: () => client,
    getDatabase: () => database, Date
  });
  return { elements, timers, state, controller, pushes, receipts, setSessionOwner: value => { sessionOwner = value; } };
}

(async () => {
  {
    const h = setup();
    h.controller.setOwner('user-1');
    assert.equal(h.elements.get('cloudPushBtn').disabled, false);
    assert.equal(h.elements.get('cloudPauseBtn').disabled, true);
    assert.equal(h.controller.schedule(0), false, 'automatic upload is blocked until explicit consent');
    assert.equal(h.timers.size, 0);
    const result = await h.controller.run(true);
    assert.equal(result.confirmed, 1);
    assert.equal(h.pushes.length, 1);
    assert.equal(h.pushes[0].owner, 'user-1');
    assert.equal(h.pushes[0].receiptArg, h.receipts);
    assert.equal(h.elements.get('cloudPushStatus').className, 'journal-status success');
    assert.match(h.elements.get('cloudPushStatus').textContent, /Отправка подтверждена/);
    assert.equal(h.elements.get('cloudPauseBtn').disabled, false);
    assert.equal(h.controller.schedule(25), true);
    assert.equal(h.timers.size, 1);
    const [timerId, timer] = [...h.timers.entries()][0];
    assert.equal(timer.delay, 25);
    h.timers.delete(timerId);
    await timer.fn();
    await Promise.resolve();
    assert.equal(h.pushes.length, 2);
    h.controller.pause();
    assert.equal(h.controller.getState().consent, null);
    assert.equal(h.elements.get('cloudPauseBtn').disabled, true);
    assert.match(h.elements.get('cloudPushStatus').textContent, /Автоотправка остановлена/);
  }

  {
    const h = setup({ confirm: false });
    h.controller.setOwner('user-1');
    assert.equal(await h.controller.run(true), false);
    assert.equal(h.pushes.length, 0, 'declined manual consent prevents upload');
    assert.equal(h.controller.getState().consent, null);
  }

  {
    const h = setup({ ready: false });
    h.controller.setOwner('user-1');
    assert.equal(await h.controller.run(true), false);
    assert.equal(h.pushes.length, 0);
    assert.match(h.elements.get('cloudPushStatus').textContent, /Дождитесь чтения/);
  }

  {
    const h = setup({ readOnly: true });
    const before = JSON.stringify(h.state.envelope);
    h.controller.setOwner('user-1');
    assert.equal(await h.controller.run(true), false);
    assert.equal(h.pushes.length, 0);
    assert.equal(JSON.stringify(h.state.envelope), before, 'read-only journal is not modified');
    assert.match(h.elements.get('cloudPushStatus').textContent, /отправка заблокирована/);
  }

  {
    const h = setup({ receiptsAvailable: false });
    h.controller.setOwner('user-1');
    await h.controller.run(true);
    assert.equal(h.pushes[0].receiptArg, null, 'receipt cache is omitted without IndexedDB/crypto');
  }

  {
    const h = setup();
    h.controller.setOwner('user-1');
    h.controller.schedule(100);
    assert.equal(h.timers.size, 0, 'schedule still requires explicit consent');
    await h.controller.run(true);
    h.controller.schedule(100);
    const [oldTimer] = h.timers.keys();
    assert.ok(oldTimer);
    h.controller.setOwner('user-2');
    assert.equal(h.timers.size, 0, 'account switch cancels the prior account timer');
    assert.equal(h.controller.getState().consent, null);
    assert.equal(h.elements.get('cloudPushBtn').disabled, false);
    assert.equal(h.elements.get('cloudPauseBtn').disabled, true);
  }

  {
    const h = setup();
    h.controller.setOwner('user-1');
    h.setSessionOwner('other-user');
    const result = await h.controller.run(true);
    assert.equal(result, false, 'a mismatched authenticated session is rejected');
    assert.match(h.elements.get('cloudPushStatus').textContent, /Сессия изменена/);
    assert.equal(JSON.stringify(h.state.envelope), JSON.stringify({ observations: [{ id: 'observation-1' }], followups: [], actualTrades: [] }));
  }

  assert.throws(() => createJournalCloudSyncController({}), /JOURNAL_CLOUD_SYNC_DEPS/);
  console.log('PASS journal cloud sync controller: explicit consent, owner/session guards, scheduling, pause, receipt fallback and local-data preservation');
})().catch(error => { console.error(error); process.exitCode = 1; });
