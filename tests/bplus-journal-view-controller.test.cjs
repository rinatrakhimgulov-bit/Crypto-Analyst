'use strict';
const assert = require('node:assert/strict');
const { createJournalViewController } = require('../src/app/journal/journal-view-controller.cjs');

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.textContent = '';
    this.className = '';
    this.value = '';
    this.disabled = false;
  }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); return item; }
  replaceChildren(...items) { this.children = [...items]; }
}

function setup({ count = 12, readOnly = false, error = null } = {}) {
  const ids = [
    'journalStatus', 'journalCount', 'journalList', 'journalExportBtn',
    'journalFollowupObservation', 'journalTradeObservation',
    'journalAddFollowup', 'journalAddTrade'
  ];
  const elements = new Map(ids.map(id => [id, new FakeElement(id.includes('Observation') ? 'select' : 'div')]));
  const document = {
    getElementById(id) { return elements.get(id) || null; },
    createElement(tag) { return new FakeElement(tag); }
  };
  const observations = Array.from({ length: count }, (_, i) => ({
    id: 'observation-' + (i + 1),
    capturedAtMs: 1700000000000 + i * 60000,
    market: { source: i % 2 ? 'OKX' : 'Bybit', symbol: i % 2 ? 'ETHUSDT' : 'BTCUSDT', interval: i % 3 ? '240' : '60' },
    decision: i % 2 ? 'LONG' : 'WAIT',
    priceContext: { lastPrice: 100 + i },
    dataQuality: { status: 'VALID', reasonCodes: [] },
    candleWindow: [{}, {}, {}],
    analysisSnapshot: { reasons: ['reason-' + (i + 1)] }
  }));
  const newest = observations.at(-1);
  const state = {
    envelope: {
      observations,
      followups: [{ id: 'followup-1', observationId: newest?.id }],
      actualTrades: [{ id: 'trade-1', observationId: newest?.id }]
    },
    readOnly,
    error,
    storageMode: 'indexeddb'
  };
  elements.get('journalFollowupObservation').value = newest?.id || '';
  elements.get('journalTradeObservation').value = newest?.id || '';
  const controller = createJournalViewController({ document, journalState: state, fmtPrice: value => '$' + value.toFixed(2) });
  return { elements, observations, state, controller };
}

{
  const { elements, observations, controller } = setup();
  controller.render();
  assert.equal(elements.get('journalCount').textContent, '12 наблюдений');
  assert.equal(elements.get('journalExportBtn').disabled, false);
  assert.equal(elements.get('journalStatus').textContent, 'IndexedDB · 1 отметок · 1 фактических сделок');
  assert.equal(elements.get('journalList').children.length, 11, 'render keeps the latest ten and adds one overflow note');
  const first = elements.get('journalList').children[0];
  assert.equal(first.tagName, 'article');
  assert.equal(first.children[0].children[0].textContent, 'OKX · ETHUSDT · 4H');
  assert.equal(first.children[1].textContent.includes('$111.00'), true);
  assert.equal(first.children[2].textContent, 'reason-12');
  const snapshot = JSON.parse(first.children[3].children[1].textContent);
  assert.equal(snapshot.observation.id, observations.at(-1).id);
  assert.equal(snapshot.followups.length, 1);
  assert.equal(snapshot.actualTrades.length, 1);
  assert.equal(elements.get('journalList').children[10].textContent, 'Показаны последние 10 из 12. Полная история доступна в JSON-экспорте.');
  const followupSelect = elements.get('journalFollowupObservation');
  const tradeSelect = elements.get('journalTradeObservation');
  assert.equal(followupSelect.children.length, 12);
  assert.equal(followupSelect.children[0].value, observations.at(-1).id);
  assert.equal(followupSelect.value, observations.at(-1).id, 'existing selection is preserved');
  assert.equal(tradeSelect.children.length, 12);
  assert.equal(elements.get('journalAddFollowup').disabled, false);
  assert.equal(elements.get('journalAddTrade').disabled, false);
}

{
  const { elements, state, controller } = setup({ readOnly: true, error: 'IndexedDB unavailable' });
  controller.render();
  assert.equal(elements.get('journalStatus').textContent, 'Ошибка журнала: IndexedDB unavailable');
  assert.equal(elements.get('journalStatus').className, 'journal-status error');
  assert.equal(elements.get('journalExportBtn').disabled, true);
  assert.equal(elements.get('journalAddFollowup').disabled, true);
  assert.equal(elements.get('journalAddTrade').disabled, true);
  state.envelope.observations = [];
  controller.render();
  assert.equal(elements.get('journalList').children.length, 1);
  assert.equal(elements.get('journalList').children[0].textContent, 'Данные не изменены. Исправьте источник или восстановите журнал из резервной копии.');
  assert.equal(elements.get('journalFollowupObservation').disabled, true);
  assert.equal(elements.get('journalTradeObservation').disabled, true);
}

{
  const { controller } = setup();
  controller.setStatus('Saved', 'success');
  assert.equal(controller.renderSelectors instanceof Function, true);
}

assert.throws(() => createJournalViewController({}), /JOURNAL_VIEW_DEPS/);
console.log('PASS journal view controller: latest-ten rendering, snapshot details, selector preservation, read-only state and dependency guards');
