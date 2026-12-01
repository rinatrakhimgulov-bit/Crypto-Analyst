'use strict';

// Isolated journal service. Host owns storage and UI notifications; no real user data
// is accessed until initialize() is explicitly called.
function createJournalService({window, JournalLocalArchive, journalUpdateCaptureAvailability, journalRender, cloudPushSchedule, Date=globalThis.Date, Math=globalThis.Math} = {}) {
  if (!window || !JournalLocalArchive ||
      typeof JournalLocalArchive.open !== 'function' || typeof JournalLocalArchive.persist !== 'function' ||
      [journalUpdateCaptureAvailability,journalRender,cloudPushSchedule].some(fn=>typeof fn !== 'function')) {
    throw new TypeError('Journal dependencies required');
  }
// @ca-compat-body:start
    const JOURNAL_STORAGE_KEY = 'cryptoAnalyst.marketJournal.v1';
    const JOURNAL_FORMAT = 'crypto-analyst-journal';
    const JOURNAL_FORMAT_VERSION = 1;
    const JOURNAL_RECORD_SCHEMA_VERSION = 1;
    const JOURNAL_MAX_OBSERVATIONS = 100;
    const JOURNAL_MAX_FOLLOWUPS = 500;
    const JOURNAL_MAX_TRADES = 100;
    const JOURNAL_MAX_CANDLES = 160;
    const journalState = {
      envelope: { format: JOURNAL_FORMAT, formatVersion: JOURNAL_FORMAT_VERSION, exportedAt: null,
        observations: [], followups: [], actualTrades: [] },
      readOnly: false,
      error: null,
      ready: false,
      saving: false,
      storageMode: 'initializing'
    };
    let journalDb=null;
    let journalInitTask=null;
    function journalDeepFreeze(value) {
      if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
      Object.keys(value).forEach((key) => journalDeepFreeze(value[key]));
      return Object.freeze(value);
    }
    function journalClone(value) { return JSON.parse(JSON.stringify(value)); }
    function journalId() {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
      const bytes = new Uint8Array(16);
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') window.crypto.getRandomValues(bytes);
      else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    function journalEmptyEnvelope() {
      return { format: JOURNAL_FORMAT, formatVersion: JOURNAL_FORMAT_VERSION, exportedAt: null,
        observations: [], followups: [], actualTrades: [] };
    }
    function journalCanonical(value) {
      if (Array.isArray(value)) return value.map(journalCanonical);
      if (value && typeof value === 'object') {
        const out = {};
        Object.keys(value).sort().forEach((key) => { out[key] = journalCanonical(value[key]); });
        return out;
      }
      return value;
    }
    function journalSameRecord(a, b) {
      return JSON.stringify(journalCanonical(a)) === JSON.stringify(journalCanonical(b));
    }
    function journalValidateEnvelope(envelope) {
      if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
          envelope.format !== JOURNAL_FORMAT || envelope.formatVersion !== JOURNAL_FORMAT_VERSION ||
          !Array.isArray(envelope.observations) || !Array.isArray(envelope.followups) ||
          !Array.isArray(envelope.actualTrades)) throw new Error('Неверный формат или версия файла журнала.');
      if (envelope.observations.length > JOURNAL_MAX_OBSERVATIONS ||
          envelope.followups.length > JOURNAL_MAX_FOLLOWUPS ||
          envelope.actualTrades.length > JOURNAL_MAX_TRADES) throw new Error('Файл превышает допустимые лимиты записей.');
      const ids = new Map();
      const observationIds = new Set();
      const checkId = (record, type) => {
        if (!record || typeof record !== 'object' || Array.isArray(record) ||
            record.recordType !== type || record.schemaVersion !== JOURNAL_RECORD_SCHEMA_VERSION ||
            typeof record.id !== 'string' || record.id.length < 8 || ids.has(record.id)) {
          throw new Error('В журнале обнаружена запись с неверной схемой или повторяющимся ID.');
        }
        ids.set(record.id, type);
      };
      envelope.observations.forEach((record) => {
        checkId(record, 'observation');
        if (!Number.isSafeInteger(record.capturedAtMs) || typeof record.capturedAt !== 'string' ||
            !Number.isFinite(Date.parse(record.capturedAt)) ||
            Math.abs(Date.parse(record.capturedAt) - record.capturedAtMs) > 1000 ||
            !record.market || typeof record.market.symbol !== 'string' ||
            typeof record.market.interval !== 'string' ||
            !['LONG', 'SHORT', 'WAIT'].includes(record.decision) ||
            !record.priceContext || (record.priceContext.lastPrice != null && !Number.isFinite(record.priceContext.lastPrice)) ||
            typeof record.priceContext.source !== 'string' ||
            !record.dataQuality || typeof record.dataQuality.status !== 'string' ||
            !Array.isArray(record.dataQuality.reasonCodes) ||
            !record.analysisSnapshot || !Array.isArray(record.analysisSnapshot.reasons) ||
            !Array.isArray(record.candleWindow) || record.candleWindow.length === 0 ||
            record.candleWindow.length > JOURNAL_MAX_CANDLES) {
          throw new Error('Наблюдение содержит неполные или некорректные обязательные поля.');
        }
        for (let i = 1; i < record.candleWindow.length; i++) {
          if (record.candleWindow[i].ts <= record.candleWindow[i - 1].ts) {
            throw new Error('Свечи в снимке должны идти строго по времени без повторов.');
          }
        }
        record.candleWindow.forEach((candle) => {
          if (!candle || !Number.isSafeInteger(candle.ts) || candle.ts > record.capturedAtMs ||
              !Number.isSafeInteger(candle.closeTs) || !['closed', 'forming'].includes(candle.finality) ||
              !['open', 'high', 'low', 'close', 'volume', 'turnover'].every((key) => Number.isFinite(candle[key])) ||
              candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
              candle.volume < 0 || candle.turnover < 0 ||
              candle.high < Math.max(candle.open, candle.close, candle.low) ||
              candle.low > Math.min(candle.open, candle.close, candle.high)) {
            throw new Error('В окне свечей обнаружена некорректная свеча или временная метка.');
          }
        });
        observationIds.add(record.id);
      });
      const followupStatuses = ['setup_formed', 'triggered', 'invalidated', 'expired', 'missed', 'still_waiting', 'manual_note'];
      envelope.followups.forEach((record) => {
        checkId(record, 'followup');
        if (!observationIds.has(record.observationId) || !Number.isSafeInteger(record.recordedAtMs) ||
            typeof record.recordedAt !== 'string' || !Number.isFinite(Date.parse(record.recordedAt)) ||
            Math.abs(Date.parse(record.recordedAt) - record.recordedAtMs) > 1000 ||
            !followupStatuses.includes(record.status) ||
            (record.observedPrice != null && (!Number.isFinite(record.observedPrice) || record.observedPrice <= 0)) ||
            (record.note != null && (typeof record.note !== 'string' || record.note.length > 500))) {
          throw new Error('Некорректная отметка журнала или ссылка на наблюдение.');
        }
      });
      envelope.actualTrades.forEach((record) => {
        checkId(record, 'actual_trade');
        if (!observationIds.has(record.observationId) || !Number.isSafeInteger(record.recordedAtMs) ||
            typeof record.recordedAt !== 'string' || !Number.isFinite(Date.parse(record.recordedAt)) ||
            Math.abs(Date.parse(record.recordedAt) - record.recordedAtMs) > 1000 ||
            !['LONG', 'SHORT'].includes(record.side) ||
            !['open', 'closed', 'void'].includes(record.status) ||
            !Number.isFinite(record.entryPrice) || record.entryPrice <= 0) {
          throw new Error('Некорректная запись фактической сделки или ссылка на наблюдение.');
        }
        if (record.status === 'closed' && (!Number.isFinite(record.exitPrice) || record.exitPrice <= 0)) {
          throw new Error('Закрытая сделка должна содержать цену выхода.');
        }
        if (record.status === 'closed' && (!Number.isSafeInteger(record.entryAtMs) || !Number.isSafeInteger(record.exitAtMs) ||
            record.entryAtMs > record.exitAtMs || record.exitAtMs > record.recordedAtMs ||
            typeof record.entryAt !== 'string' || typeof record.exitAt !== 'string' ||
            !Number.isFinite(Date.parse(record.entryAt)) || !Number.isFinite(Date.parse(record.exitAt)) ||
            Math.abs(Date.parse(record.entryAt) - record.entryAtMs) > 1000 ||
            Math.abs(Date.parse(record.exitAt) - record.exitAtMs) > 1000)) {
          throw new Error('Время входа и выхода фактической сделки некорректно.');
        }
        if (record.quantity != null && (!Number.isFinite(record.quantity) || record.quantity <= 0)) throw new Error('Количество сделки некорректно.');
        if (record.fees != null && (!Number.isFinite(record.fees) || record.fees < 0)) throw new Error('Комиссии сделки некорректны.');
        if (record.funding != null && !Number.isFinite(record.funding)) throw new Error('Funding сделки некорректен.');
        if (record.netPnl != null && !Number.isFinite(record.netPnl)) throw new Error('Результат сделки некорректен.');
      });
      return true;
    }
    function journalFreezeEnvelope(envelope) {
      const copy = journalClone(envelope);
      copy.observations = copy.observations.map(journalDeepFreeze);
      copy.followups = copy.followups.map(journalDeepFreeze);
      copy.actualTrades = copy.actualTrades.map(journalDeepFreeze);
      return journalDeepFreeze(copy);
    }
    async function journalWriteEnvelope(envelope) {
      if (!journalState.ready || journalState.saving) throw new Error('Журнал занят сохранением. Повторите после завершения.');
      if (journalState.readOnly) throw new Error('Журнал только для чтения. Существующие данные не перезаписаны.');
      journalValidateEnvelope(envelope);
      journalState.saving=true;
      journalUpdateCaptureAvailability();
      try {
        const saved=await JournalLocalArchive.persist(journalDb,envelope,journalValidateEnvelope,journalSameRecord);
        journalState.envelope=journalFreezeEnvelope(saved);
        journalState.error=null;
        journalRender();
        cloudPushSchedule();
      } catch(error) {
        throw Error('Не удалось сохранить журнал: '+(error?.message||String(error)));
      } finally {
        journalState.saving=false;
        journalUpdateCaptureAvailability();
      }
    }
    async function journalInitialize() {
      if(journalInitTask)return journalInitTask;
      journalInitTask=(async()=>{
        journalState.ready=false;
        journalState.readOnly=false;
        journalState.error=null;
        journalUpdateCaptureAvailability();
        let legacy=journalEmptyEnvelope();
        try{
          const raw=window.localStorage.getItem(JOURNAL_STORAGE_KEY);
          if(raw){legacy=JSON.parse(raw);journalValidateEnvelope(legacy);}
          journalState.envelope=journalFreezeEnvelope(legacy);
          try{
            journalDb=await JournalLocalArchive.open(window.indexedDB);
            const saved=await JournalLocalArchive.persist(journalDb,legacy,journalValidateEnvelope,journalSameRecord);
            journalState.envelope=journalFreezeEnvelope(saved);
            journalState.storageMode='indexeddb';
          }catch(error){
            journalState.storageMode='blocked';
            journalState.readOnly=true;
            journalState.error='IndexedDB: '+(error?.message||String(error))+'; исходная копия сохранена';
          }
        }catch(error){
          journalState.readOnly=true;
          journalState.storageMode='blocked';
          journalState.error=error?.message||String(error);
        }finally{
          journalState.ready=true;
          journalRender();
          journalUpdateCaptureAvailability();
        }
      })();
      return journalInitTask;
    }
// @ca-compat-body:end
  return {state:journalState, initialize:journalInitialize, write:journalWriteEnvelope,
    validate:journalValidateEnvelope, freeze:journalFreezeEnvelope, empty:journalEmptyEnvelope,
    same:journalSameRecord, id:journalId, storageKey:JOURNAL_STORAGE_KEY,
    clone:journalClone, canonical:journalCanonical, deepFreeze:journalDeepFreeze,
    getDatabase:()=>journalDb, constants:Object.freeze({JOURNAL_STORAGE_KEY,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,JOURNAL_RECORD_SCHEMA_VERSION,JOURNAL_MAX_OBSERVATIONS,JOURNAL_MAX_FOLLOWUPS,JOURNAL_MAX_TRADES,JOURNAL_MAX_CANDLES})};
}
module.exports={createJournalService};
