'use strict';
const assert = require('node:assert/strict');
const { createJournalOperationsController } = require('../src/app/journal/journal-operations-controller.cjs');

function setup({ readOnly = false, reportStatus = 'VALID', maxObservations = 100 } = {}) {
  let now = 1800000000000;
  let nextId = 0;
  const timers = [];
  const links = [];
  const elements = new Map();
  const document = {
    body: { appendChild(link) { links.push(link); } },
    createElement(tag) {
      return { tag, href: '', download: '', clicked: false, removed: false,
        click() { this.clicked = true; }, remove() { this.removed = true; } };
    }
  };
  const window = { setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; } };
  const NativeDate = Date;
  class FakeDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const candle = (ts, close, confirmed = true) => ({
    ts, closeTs: ts + 60000, open: close - 1, high: close + 2, low: close - 2,
    close, volume: 10, turnover: close * 10, confirmed
  });
  const closed = candle(now - 120000, 100, true);
  const forming = candle(now - 60000, 101, false);
  const dataset = {
    source: 'OKX', provider: { venue: 'OKX', provider_id: 'okx-v5', provider_symbol: 'BTC-USDT-SWAP' },
    marketType: 'Linear Perpetual', symbol: 'BTCUSDT', interval: '60', hostUsed: 'okx.test',
    fetchedAtLocalMs: now - 1000, closedCandles: [closed], allCandles: [closed, forming],
    prices: { currentMarketPrice: 101, currentPriceSource: 'OKX REST ticker' },
    quality: { source: 'OKX' }, qualityReport: { status: reportStatus, validator_version: 'b1-test', reasons: [] }
  };
  const analysis = { decision: 'LONG', reasons: ['structure aligned'], metrics: { atr: 2 }, levels: { support: 98 }, qualityGate: { blocked: false } };
  const state = { symbol: 'BTCUSDT', interval: '60', snapshotsByKey: new Map([['okx:BTCUSDT:60', { dataset, analysis }]]) };
  const journalState = {
    ready: true, saving: false, readOnly,
    envelope: { format: 'crypto-analyst-journal', formatVersion: 1, exportedAt: null, observations: [], followups: [], actualTrades: [] }
  };
  const writes = [], statuses = [], revoked = [];
  const BlobMock = class { constructor(parts, options) { this.parts = parts; this.type = options.type; } };
  const URLMock = { createObjectURL(blob) { return 'blob:' + blob.parts.length; }, revokeObjectURL(value) { revoked.push(value); } };
  const policy = {
    VERSION: 'closed-candle-events-v1', MIN_EVENT_MS: 900000,
    lastClosed(record) { return record.capturePolicy?.closedTs ?? record.candleWindow?.filter(x => x.finality === 'closed').at(-1)?.closeTs ?? null; },
    signature() { return 'signature-v1'; },
    compact(value) { return value; },
    decide(records, symbol, interval, closedTs, capturedAtMs, signature) { return records.length ? 'SIGNIFICANT_CHANGE' : 'INITIAL_BASELINE'; }
  };
  const controller = createJournalOperationsController({
    document, window, state, makeKey: (symbol, interval) => 'okx:' + symbol + ':' + interval, journalState,
    JOURNAL_MAX_OBSERVATIONS: maxObservations, JOURNAL_MAX_CANDLES: 160,
    JOURNAL_FORMAT: 'crypto-analyst-journal', JOURNAL_FORMAT_VERSION: 1, JOURNAL_RECORD_SCHEMA_VERSION: 1,
    journalWriteEnvelope: async next => { writes.push(JSON.parse(JSON.stringify(next))); journalState.envelope = next; },
    journalValidateEnvelope: envelope => {
      if (!envelope || envelope.format !== 'crypto-analyst-journal' ||
          !Array.isArray(envelope.observations) || !Array.isArray(envelope.followups) || !Array.isArray(envelope.actualTrades)) throw Error('invalid envelope');
    },
    journalId: () => 'record-' + (++nextId),
    journalClone: value => JSON.parse(JSON.stringify(value)),
    journalSameRecord: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    JournalCapturePolicy: policy, fmtPrice: value => '$' + Number(value).toFixed(2),
    freshLiveTicker: () => ({ lastPrice: 102, providerEventTimeMs: now, receivedAtMs: now }),
    runB2Analysis: () => ({ status: 'VALID', engineVersion: 'b2-test', setups: { setup_candidates: [{ id: 'setup-1' }] } }),
    OKX_PREVIEW: true, Blob: BlobMock, URL: URLMock, Date: FakeDate,
    setStatus: (message, kind = '') => statuses.push({ message, kind })
  });
  return { controller, state, journalState, writes, statuses, links, timers, revoked, dataset, setNow: value => { now = value; }, now: () => now };
}

(async () => {
  {
    const h = setup();
    assert.equal(h.controller.canCapture(), true);
    const record = await h.controller.captureObservation('MANUAL');
    assert.equal(record.decision, 'LONG');
    assert.equal(record.market.source, 'OKX');
    assert.equal(record.priceContext.source, 'OKX WS lastPrice');
    assert.equal(record.priceContext.lastPrice, 102);
    assert.equal(record.candleWindow.length, 2);
    assert.equal(record.capturePolicy.trigger, 'MANUAL');
    assert.equal(h.journalState.envelope.observations.length, 1);
    assert.equal(h.writes.length, 1);
    assert.equal(h.statuses.at(-1).kind, 'success');
    const duplicate = await h.controller.captureObservation('MANUAL');
    assert.equal(duplicate.id, record.id);
    assert.equal(h.writes.length, 1, 'duplicate snapshot does not create a second record');
  }

  {
    const h = setup();
    const record = await h.controller.captureObservation('AUTO');
    assert.equal(record.captureMode, 'AUTO');
    assert.equal(record.capturePolicy.trigger, 'INITIAL_BASELINE');
    assert.equal(await h.controller.autoCaptureObservation(), false, 'same closed candle is not captured twice during cooldown');
  }

  {
    const h = setup({ reportStatus: 'STALE' });
    assert.equal(h.controller.canCapture(), false);
    await assert.rejects(h.controller.captureObservation('MANUAL'), /Нет согласованного снимка/);
  }

  {
    const h = setup({ readOnly: true });
    assert.equal(h.controller.canCapture(), false);
    assert.throws(() => h.controller.exportJournal(), /Экспорт недоступен/);
    await assert.rejects(h.controller.importEnvelope({ format: 'crypto-analyst-journal', formatVersion: 1, observations: [], followups: [], actualTrades: [] }), /Импорт запрещён/);
  }

  {
    const h = setup();
    await h.controller.captureObservation('MANUAL');
    h.controller.exportJournal();
    assert.equal(h.links.length, 1);
    assert.equal(h.links[0].clicked, true);
    assert.equal(h.links[0].removed, true);
    assert.equal(h.links[0].download.startsWith('crypto-analyst-journal-'), true);
    assert.equal(h.timers[0].delay, 1000);
    h.timers[0].fn();
    assert.equal(h.revoked.length, 1);
  }

  {
    const h = setup();
    const incoming = {
      format: 'crypto-analyst-journal', formatVersion: 1, exportedAt: null,
      observations: [{ id: 'imported-1', recordType: 'observation' }], followups: [], actualTrades: []
    };
    await h.controller.importEnvelope(incoming);
    assert.equal(h.journalState.envelope.observations.length, 1);
    assert.equal(h.writes.length, 1);
    const before = JSON.stringify(h.journalState.envelope);
    await assert.rejects(h.controller.importEnvelope({
      format: 'crypto-analyst-journal', formatVersion: 1, exportedAt: null,
      observations: [{ id: 'imported-1', recordType: 'observation', changed: true }], followups: [], actualTrades: []
    }), /Конфликт ID/);
    assert.equal(JSON.stringify(h.journalState.envelope), before, 'ID conflict does not mutate the existing archive');
    await h.controller.importFile({ async text() { return JSON.stringify({ format: 'crypto-analyst-journal', formatVersion: 1, exportedAt: null, observations: [], followups: [], actualTrades: [] }); } });
    assert.equal(h.writes.length, 2);
  }

  {
    const h = setup();
    const observation = await h.controller.captureObservation('MANUAL');
    const followup = await h.controller.addFollowup({ observationId: observation.id, status: 'triggered', observedPrice: '103', note: 'Retest confirmed' });
    assert.equal(followup.observedPrice, 103);
    assert.equal(h.journalState.envelope.observations.length, 1);
    assert.equal(h.journalState.envelope.followups.length, 1);
    await assert.rejects(h.controller.addFollowup({ observationId: observation.id, status: 'unknown' }), /Неизвестный статус/);
    const trade = await h.controller.addActualTrade({
      observationId: observation.id, side: 'LONG', entryPrice: '100', exitPrice: '110', quantity: '2',
      fees: '1', funding: '0', entryAt: new Date(h.now() - 30000).toISOString(),
      exitAt: new Date(h.now() - 10000).toISOString(), recordedAtMs: h.now()
    });
    assert.equal(trade.grossPnl, 20);
    assert.equal(trade.netPnl, 19);
    assert.equal(h.journalState.envelope.actualTrades.length, 1);
    await assert.rejects(h.controller.addActualTrade({
      observationId: observation.id, side: 'LONG', entryPrice: 0, exitPrice: 110,
      entryAt: new Date(h.now() - 30000).toISOString(), exitAt: new Date(h.now() - 10000).toISOString()
    }), /положительные цены/);
  }

  assert.throws(() => createJournalOperationsController({}), /JOURNAL_OPERATIONS_DEPS/);
  console.log('PASS journal operations controller: capture/dedup, auto-capture policy, immutable import/export, follow-ups, trade PnL and read-only guards');
})().catch(error => { console.error(error); process.exitCode = 1; });
