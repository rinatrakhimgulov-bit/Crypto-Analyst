'use strict';

// Journal operations own immutable observation/follow-up/trade creation and
// import/export. Persistence remains delegated to the existing journal service.
function createJournalOperationsController(deps = {}) {
  const {
    document, window, state, makeKey, journalState,
    JOURNAL_MAX_OBSERVATIONS, JOURNAL_MAX_CANDLES,
    JOURNAL_FORMAT, JOURNAL_FORMAT_VERSION, JOURNAL_RECORD_SCHEMA_VERSION,
    journalWriteEnvelope, journalValidateEnvelope, journalId, journalClone, journalSameRecord,
    JournalCapturePolicy, fmtPrice, freshLiveTicker, runB2Analysis, OKX_PREVIEW,
    Blob, URL, setStatus
  } = deps;
  const Date = deps.Date || globalThis.Date;
  if (!document || typeof document.createElement !== 'function' || !document.body ||
      !window || typeof window.setTimeout !== 'function' ||
      !state || !(state.snapshotsByKey instanceof Map) || typeof makeKey !== 'function' ||
      !journalState || !journalState.envelope ||
      !Number.isSafeInteger(JOURNAL_MAX_OBSERVATIONS) || !Number.isSafeInteger(JOURNAL_MAX_CANDLES) ||
      typeof JOURNAL_FORMAT !== 'string' || !Number.isSafeInteger(JOURNAL_FORMAT_VERSION) ||
      !Number.isSafeInteger(JOURNAL_RECORD_SCHEMA_VERSION) ||
      [journalWriteEnvelope, journalValidateEnvelope, journalId, journalClone, journalSameRecord,
        fmtPrice, freshLiveTicker, runB2Analysis, setStatus].some(fn => typeof fn !== 'function') ||
      !JournalCapturePolicy || typeof JournalCapturePolicy.signature !== 'function' ||
      typeof JournalCapturePolicy.decide !== 'function' || typeof JournalCapturePolicy.lastClosed !== 'function' ||
      typeof Blob !== 'function' || !URL || typeof URL.createObjectURL !== 'function' ||
      typeof URL.revokeObjectURL !== 'function' || !Date || typeof Date.now !== 'function') {
    throw new TypeError('JOURNAL_OPERATIONS_DEPS');
  }

  function canCapture() {
    if (state.interval === '5') return false; // chart-only, not an admitted journal/decision timeframe
    const cached = state.snapshotsByKey.get(makeKey(state.symbol, state.interval));
    const dataset = cached && cached.dataset;
    const report = dataset && dataset.qualityReport;
    return Boolean(journalState.ready && !journalState.saving && !journalState.readOnly &&
      journalState.envelope.observations.length < JOURNAL_MAX_OBSERVATIONS &&
      dataset && cached.analysis && report && report.status && report.status !== 'UNASSESSED' && report.status !== 'STALE' &&
      Array.isArray(dataset.allCandles) && dataset.allCandles.length > 0 && Number.isSafeInteger(dataset.fetchedAtLocalMs));
  }

  function captureKey(dataset, analysis, report) {
    const tail = dataset.allCandles.slice(-2).map((candle) => [
      candle.ts, Number.isSafeInteger(candle.closeTs) ? candle.closeTs : candle.ts,
      candle.open, candle.high, candle.low, candle.close, candle.volume, candle.turnover
    ]);
    return JSON.stringify([...(dataset.source === 'OKX' ? ['okx-v5-rest'] : []), dataset.symbol, dataset.interval, report.status,
      analysis.decision, Boolean(analysis.qualityGate && analysis.qualityGate.blocked), tail]);
  }

  async function captureObservation(captureMode = 'MANUAL') {
    if (!canCapture()) throw new Error('Нет согласованного снимка с оценённым качеством данных. Обновите рынок и дождитесь результата.');
    const cached = state.snapshotsByKey.get(makeKey(state.symbol, state.interval));
    const dataset = cached.dataset;
    const analysis = cached.analysis;
    const report = dataset.qualityReport;
    const closedTs = dataset.closedCandles?.at(-1)?.closeTs;
    if (captureMode === 'AUTO' && (!Number.isSafeInteger(closedTs) || closedTs > Date.now())) return null;
    // Do not rerun heavy B2 on every tick solely for the journal if the event cooldown is active.
    const prior = journalState.envelope.observations.filter(r =>
      r.market.symbol === dataset.symbol && r.market.interval === dataset.interval &&
      ((r.market.source === 'OKX') === (dataset.source === 'OKX')));
    const newest = prior.reduce((a, b) => !a || b.capturedAtMs > a.capturedAtMs ? b : a, null);
    const maxClosed = prior.reduce((a, b) => Math.max(a, JournalCapturePolicy.lastClosed(b) ?? -Infinity), -Infinity);
    if (captureMode === 'AUTO' && (closedTs < maxClosed ||
        (closedTs === maxClosed && newest && Date.now() - newest.capturedAtMs < JournalCapturePolicy.MIN_EVENT_MS))) return null;
    const key = captureKey(dataset, analysis, report);
    const existing = journalState.envelope.observations.find(entry => entry.captureKey === key);
    if (existing) {
      setStatus('Этот аналитический снимок уже записан. Дубликат не создан.');
      return existing;
    }
    const capturedAtMs = Date.now();
    const live = freshLiveTicker(dataset.symbol);
    let b2;
    try { b2 = runB2Analysis(dataset); }
    catch (error) { b2 = { status: 'BLOCKED', stage: 'B2-runtime', reasons: [error && error.message ? error.message : 'B2_RUNTIME_ERROR'] }; }
    const signature = JournalCapturePolicy.signature(analysis, report, b2);
    const trigger = captureMode === 'AUTO'
      ? JournalCapturePolicy.decide(prior, dataset.symbol, dataset.interval, closedTs, capturedAtMs, signature)
      : 'MANUAL';
    if (!trigger) return null;
    const startIndex = Math.max(0, dataset.allCandles.length - JOURNAL_MAX_CANDLES);
    const candleWindow = dataset.allCandles.slice(startIndex).map((candle, index) => ({
      ts: candle.ts,
      closeTs: Number.isSafeInteger(candle.closeTs) ? candle.closeTs : candle.ts,
      open: candle.open, high: candle.high, low: candle.low, close: candle.close,
      volume: candle.volume, turnover: candle.turnover,
      finality: startIndex + index < dataset.closedCandles.length ? 'closed' : 'forming'
    })).filter(candle => Number.isSafeInteger(candle.ts) && candle.ts <= capturedAtMs);
    if (!candleWindow.length) throw new Error('Нет свечей с корректными временными метками для снимка.');
    const qualityReasons = Array.isArray(report.reasons) ? report.reasons.map(reason => ({
      code: reason && reason.code ? String(reason.code) : 'UNSPECIFIED',
      detail: reason && reason.detail ? String(reason.detail) : ''
    })) : [];
    const qualityBlocked = report.status !== 'VALID' || Boolean(analysis.qualityGate && analysis.qualityGate.blocked);
    const decision = qualityBlocked ? 'WAIT' : (['LONG', 'SHORT', 'WAIT'].includes(analysis.decision) ? analysis.decision : 'WAIT');
    const record = {
      id: journalId(), recordType: 'observation', schemaVersion: JOURNAL_RECORD_SCHEMA_VERSION,
      captureMode: captureMode === 'AUTO' ? 'AUTO' : 'MANUAL', captureKey: key,
      capturePolicy: { version: JournalCapturePolicy.VERSION, trigger, closedTs: Number.isSafeInteger(closedTs) ? closedTs : null, signature },
      capturedAt: new Date(capturedAtMs).toISOString(), capturedAtMs,
      market: {
        source: dataset.source || 'unknown',
        ...(dataset.provider ? { venue: dataset.provider.venue, providerId: dataset.provider.provider_id, providerSymbol: dataset.provider.provider_symbol } : {}),
        marketType: dataset.marketType || 'unknown', symbol: dataset.symbol, interval: dataset.interval, hostUsed: dataset.hostUsed || null
      },
      priceContext: {
        lastPrice: live ? live.lastPrice : (dataset.prices && Number.isFinite(dataset.prices.currentMarketPrice) ? dataset.prices.currentMarketPrice : null),
        source: live ? (OKX_PREVIEW ? 'OKX WS lastPrice' : 'Bybit WS lastPrice') :
          (dataset.prices && dataset.prices.currentPriceSource ? dataset.prices.currentPriceSource : 'REST/unknown'),
        providerEventTimeMs: live && Number.isSafeInteger(live.providerEventTimeMs) ? live.providerEventTimeMs : null,
        receivedAtMs: live && Number.isSafeInteger(live.receivedAtMs) ? live.receivedAtMs : null,
        freshness: live ? 'LIVE' : 'REST_FALLBACK'
      },
      dataQuality: {
        status: report.status, validatorVersion: report.validator_version || null,
        reasonCodes: qualityReasons.map(reason => reason.code), reasons: qualityReasons,
        qualityMetrics: journalClone(dataset.quality || {}), analyticsBlocked: qualityBlocked
      },
      decision,
      analysisSnapshot: {
        reasons: Array.isArray(analysis.reasons) ? analysis.reasons.map(String) : [],
        metrics: journalClone(analysis.metrics || {}), levels: journalClone(analysis.levels || {}),
        qualityGate: journalClone(analysis.qualityGate || {}), b2: journalClone(JournalCapturePolicy.compact(b2))
      },
      candleWindow,
      appVersion: 'Crypto Analyst · B10 compact archive',
      engineVersions: {
        b1: report.validator_version || null,
        b2: b2 && (b2.engineVersion || b2.version) ? (b2.engineVersion || b2.version) : 'B2-A..G'
      }
    };
    const next = {
      format: JOURNAL_FORMAT, formatVersion: JOURNAL_FORMAT_VERSION,
      exportedAt: journalState.envelope.exportedAt,
      observations: journalState.envelope.observations.concat([record]),
      followups: journalState.envelope.followups.slice(), actualTrades: journalState.envelope.actualTrades.slice()
    };
    await journalWriteEnvelope(next);
    setStatus('Наблюдение сохранено. Исходный снимок больше не изменяется.', 'success');
    return record;
  }

  async function autoCaptureObservation() {
    if (!canCapture()) return false;
    try {
      const record = await captureObservation('AUTO');
      if (record && record.captureMode === 'AUTO') {
        const setups = record.analysisSnapshot.b2 && record.analysisSnapshot.b2.setups;
        const count = setups && Array.isArray(setups.setup_candidates) ? setups.setup_candidates.length : 0;
        setStatus('Автозапись выполнена · ' + record.decision + ' · ' + count + ' сценариев B7');
      }
      return Boolean(record);
    } catch (error) {
      setStatus('Автозапись не выполнена: ' + (error && error.message ? error.message : String(error)), 'error');
      return false;
    }
  }

  function exportJournal() {
    if (journalState.readOnly) throw new Error('Экспорт недоступен: журнал не удалось безопасно прочитать.');
    const envelope = {
      format: JOURNAL_FORMAT, formatVersion: JOURNAL_FORMAT_VERSION,
      exportedAt: new Date().toISOString(), observations: journalState.envelope.observations,
      followups: journalState.envelope.followups, actualTrades: journalState.envelope.actualTrades
    };
    journalValidateEnvelope(envelope);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'crypto-analyst-journal-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('JSON-резервная копия подготовлена.', 'success');
  }

  async function importEnvelope(incoming) {
    journalValidateEnvelope(incoming);
    if (journalState.readOnly) throw new Error('Импорт запрещён: сначала устраните ошибку чтения текущего журнала.');
    const merged = journalClone(journalState.envelope);
    const beforeCount = merged.observations.length;
    const byId = new Map();
    [...merged.observations, ...merged.followups, ...merged.actualTrades].forEach(record => byId.set(record.id, record));
    const add = (target, records) => records.forEach(record => {
      if (byId.has(record.id)) {
        if (!journalSameRecord(byId.get(record.id), record)) throw new Error('Конфликт ID ' + record.id + ': импорт отменён, существующие данные не изменены.');
        return;
      }
      target.push(journalClone(record));
      byId.set(record.id, record);
    });
    add(merged.observations, incoming.observations);
    add(merged.followups, incoming.followups);
    add(merged.actualTrades, incoming.actualTrades);
    journalValidateEnvelope(merged);
    await journalWriteEnvelope(merged);
    setStatus('Импорт завершён. Добавлено новых наблюдений: ' + (merged.observations.length - beforeCount) + '.', 'success');
  }

  async function importFile(file) {
    if (!file) return;
    await importEnvelope(JSON.parse(await file.text()));
  }

  async function addFollowup(input) {
    if (!input || typeof input.observationId !== 'string' ||
        !journalState.envelope.observations.some(record => record.id === input.observationId)) {
      throw new Error('Выберите существующее наблюдение.');
    }
    const statuses = ['setup_formed', 'triggered', 'invalidated', 'expired', 'missed', 'still_waiting', 'manual_note'];
    if (!statuses.includes(input.status)) throw new Error('Неизвестный статус отметки.');
    const price = input.observedPrice == null || input.observedPrice === '' ? null : Number(input.observedPrice);
    if (price !== null && (!Number.isFinite(price) || price <= 0)) throw new Error('Цена отметки должна быть положительным числом.');
    const note = String(input.note || '').trim();
    if (note.length > 500) throw new Error('Комментарий не должен превышать 500 символов.');
    const recordedAtMs = Number.isSafeInteger(input.recordedAtMs) ? input.recordedAtMs : Date.now();
    const record = {
      id: journalId(), recordType: 'followup', schemaVersion: JOURNAL_RECORD_SCHEMA_VERSION,
      observationId: input.observationId, recordedAt: new Date(recordedAtMs).toISOString(),
      recordedAtMs, status: input.status, observedPrice: price, note
    };
    const next = journalClone(journalState.envelope);
    next.followups.push(record);
    await journalWriteEnvelope(next);
    setStatus('Отметка добавлена. Исходное наблюдение не изменено.', 'success');
    return record;
  }

  async function addActualTrade(input) {
    if (!input || typeof input.observationId !== 'string' ||
        !journalState.envelope.observations.some(record => record.id === input.observationId)) {
      throw new Error('Выберите наблюдение, к которому относится сделка.');
    }
    if (!['LONG', 'SHORT'].includes(input.side)) throw new Error('Сторона сделки должна быть LONG или SHORT.');
    const entryPrice = Number(input.entryPrice);
    const exitPrice = Number(input.exitPrice);
    const quantity = input.quantity == null || input.quantity === '' ? null : Number(input.quantity);
    const fees = input.fees == null || input.fees === '' ? 0 : Number(input.fees);
    const funding = input.funding == null || input.funding === '' ? 0 : Number(input.funding);
    if (!Number.isFinite(entryPrice) || entryPrice <= 0 || !Number.isFinite(exitPrice) || exitPrice <= 0) {
      throw new Error('Для завершённой сделки нужны положительные цены входа и выхода.');
    }
    if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) throw new Error('Количество должно быть положительным.');
    if (!Number.isFinite(fees) || fees < 0 || !Number.isFinite(funding)) throw new Error('Проверьте комиссии и funding.');
    const recordedAtMs = Number.isSafeInteger(input.recordedAtMs) ? input.recordedAtMs : Date.now();
    if (!input.entryAt || !input.exitAt) throw new Error('Укажите фактические дату и время входа и выхода.');
    const entryAtMs = new Date(input.entryAt).getTime();
    const exitAtMs = new Date(input.exitAt).getTime();
    if (!Number.isSafeInteger(entryAtMs) || !Number.isSafeInteger(exitAtMs) ||
        entryAtMs > exitAtMs || exitAtMs > recordedAtMs) {
      throw new Error('Проверьте время входа и выхода: вход не позже выхода, выход не позже момента записи.');
    }
    const grossPnl = quantity === null ? null : (input.side === 'LONG' ? exitPrice - entryPrice : entryPrice - exitPrice) * quantity;
    const netPnl = grossPnl === null ? null : grossPnl - fees - funding;
    const record = {
      id: journalId(), recordType: 'actual_trade', schemaVersion: JOURNAL_RECORD_SCHEMA_VERSION,
      observationId: input.observationId, recordedAt: new Date(recordedAtMs).toISOString(),
      recordedAtMs, side: input.side, status: 'closed',
      entryAt: new Date(entryAtMs).toISOString(), entryAtMs,
      exitAt: new Date(exitAtMs).toISOString(), exitAtMs,
      entryPrice, exitPrice, quantity, fees, funding, grossPnl, netPnl,
      pnlCurrency: 'USDT'
    };
    const next = journalClone(journalState.envelope);
    next.actualTrades.push(record);
    await journalWriteEnvelope(next);
    setStatus('Фактическая сделка добавлена отдельно от аналитического наблюдения.', 'success');
    return record;
  }

  return Object.freeze({
    canCapture, captureKey, captureObservation, autoCaptureObservation,
    exportJournal, importEnvelope, importFile, addFollowup, addActualTrade
  });
}

module.exports = { createJournalOperationsController };
