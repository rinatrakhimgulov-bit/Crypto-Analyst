'use strict';
const assert = require('node:assert/strict');
const { createJournalUiController } = require('../src/app/journal/journal-ui-controller.cjs');

class FakeElement {
  constructor() { this.value = ''; this.files = []; this.listeners = new Map(); this.clickCount = 0; }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  removeEventListener(type, handler) { if (this.listeners.get(type) === handler) this.listeners.delete(type); }
  click() { this.clickCount++; }
  async emit(type, extra = {}) {
    const handler = this.listeners.get(type);
    if (handler) return handler({ target: this, ...extra });
  }
}

const ids = [
  'journalSaveBtn', 'journalExportBtn', 'journalImportBtn', 'journalImportInput',
  'journalAddFollowup', 'journalFollowupObservation', 'journalFollowupStatus',
  'journalFollowupPrice', 'journalFollowupNote', 'journalAddTrade',
  'journalTradeObservation', 'journalTradeSide', 'journalTradeEntry',
  'journalTradeExit', 'journalTradeEntryAt', 'journalTradeExitAt',
  'journalTradeQuantity', 'journalTradeFees', 'journalTradeFunding'
];
function setup({ failures = {} } = {}) {
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  const calls = { capture: 0, export: 0, imports: [], followups: [], trades: [], statuses: [] };
  const controller = createJournalUiController({
    document: { getElementById: id => elements.get(id) || null },
    captureObservation: async () => { calls.capture++; if (failures.capture) throw new Error(failures.capture); },
    exportJournal: () => { calls.export++; if (failures.export) throw new Error(failures.export); },
    importFile: async file => { calls.imports.push(file); if (failures.imports) throw new Error(failures.imports); },
    addFollowup: async value => { calls.followups.push(value); if (failures.followups) throw new Error(failures.followups); },
    addActualTrade: async value => { calls.trades.push(value); if (failures.trades) throw new Error(failures.trades); },
    setStatus: (...args) => calls.statuses.push(args)
  });
  return { elements, calls, controller };
}

(async () => {
  {
    const h = setup();
    assert.equal(h.controller.attach(), true);
    assert.equal(h.controller.attach(), false, 'attach is idempotent');
    assert.equal(h.controller.isAttached(), true);
    await h.elements.get('journalSaveBtn').emit('click');
    assert.equal(h.calls.capture, 1);
    await h.elements.get('journalExportBtn').emit('click');
    assert.equal(h.calls.export, 1);
    await h.elements.get('journalImportBtn').emit('click');
    assert.equal(h.elements.get('journalImportInput').clickCount, 1);
    const file = { name: 'journal.json' };
    const input = h.elements.get('journalImportInput');
    input.files = [file];
    input.value = 'journal.json';
    await input.emit('change');
    assert.deepEqual(h.calls.imports, [file]);
    assert.equal(input.value, '', 'file input is reset after import');
  }
  {
    const h = setup();
    h.controller.attach();
    const e = h.elements;
    e.get('journalFollowupObservation').value = 'observation-1';
    e.get('journalFollowupStatus').value = 'triggered';
    e.get('journalFollowupPrice').value = '123.45';
    e.get('journalFollowupNote').value = 'retest held';
    await e.get('journalAddFollowup').emit('click');
    assert.deepEqual(h.calls.followups, [{
      observationId: 'observation-1', status: 'triggered', observedPrice: '123.45', note: 'retest held'
    }]);
    assert.equal(e.get('journalFollowupPrice').value, '');
    assert.equal(e.get('journalFollowupNote').value, '');
  }
  {
    const h = setup();
    h.controller.attach();
    const e = h.elements;
    const values = {
      journalTradeObservation: 'observation-2', journalTradeSide: 'SHORT',
      journalTradeEntry: '100', journalTradeExit: '90',
      journalTradeEntryAt: '2026-12-01T10:00', journalTradeExitAt: '2026-12-01T11:00',
      journalTradeQuantity: '2', journalTradeFees: '0.5', journalTradeFunding: '-0.1'
    };
    for (const [id, value] of Object.entries(values)) e.get(id).value = value;
    await e.get('journalAddTrade').emit('click');
    assert.deepEqual(h.calls.trades, [{
      observationId: 'observation-2', side: 'SHORT', entryPrice: '100', exitPrice: '90',
      entryAt: '2026-12-01T10:00', exitAt: '2026-12-01T11:00',
      quantity: '2', fees: '0.5', funding: '-0.1'
    }]);
    for (const id of ['journalTradeEntry', 'journalTradeExit', 'journalTradeEntryAt', 'journalTradeExitAt',
      'journalTradeQuantity', 'journalTradeFees', 'journalTradeFunding']) assert.equal(e.get(id).value, '');
  }
  {
    const h = setup({ failures: { capture: 'capture failed', export: 'export failed', imports: 'import failed', followups: 'follow-up failed', trades: 'trade failed' } });
    h.controller.attach();
    await h.elements.get('journalSaveBtn').emit('click');
    await h.elements.get('journalExportBtn').emit('click');
    const input = h.elements.get('journalImportInput');
    input.files = [{ name: 'bad.json' }];
    await input.emit('change');
    await h.elements.get('journalAddFollowup').emit('click');
    await h.elements.get('journalAddTrade').emit('click');
    assert.deepEqual(h.calls.statuses, [
      ['capture failed', 'error'],
      ['export failed', 'error'],
      ['Импорт отменён: import failed', 'error'],
      ['follow-up failed', 'error'],
      ['trade failed', 'error']
    ]);
    assert.equal(input.value, '');
  }
  {
    const h = setup();
    h.controller.attach();
    assert.equal(h.controller.detach(), true);
    assert.equal(h.controller.detach(), false, 'detach is idempotent');
    assert.equal(h.controller.isAttached(), false);
    await h.elements.get('journalSaveBtn').emit('click');
    assert.equal(h.calls.capture, 0, 'detached UI no longer invokes journal operations');
  }
  assert.throws(() => createJournalUiController({}), /JOURNAL_UI_DEPS/);
  assert.throws(() => createJournalUiController({
    document: { getElementById: () => null },
    captureObservation: () => {}, exportJournal: () => {}, importFile: () => {},
    addFollowup: () => {}, addActualTrade: () => {}, setStatus: () => {}
  }), /JOURNAL_UI_ELEMENT/);
  console.log('PASS journal UI controller: save/export/import, follow-up and trade forms, error reporting and idempotent attach/detach');
})().catch(error => { console.error(error); process.exitCode = 1; });
