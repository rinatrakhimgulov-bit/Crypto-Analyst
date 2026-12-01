'use strict';

function createLiveDataLifecycle(deps = {}) {
  const {
    state, makeKey, document, OKX_PREVIEW = false, okxTicker = null,
    BybitWsClient, fmtPrice, B1_FINALITY_SAFETY_LAG_MS, POLL_INTERVAL_MS,
    loadAndAnalyze, BybitAdapter
  } = deps;
  const Date = deps.Date || globalThis.Date;
  const setTimeout = deps.setTimeout || globalThis.setTimeout.bind(globalThis);
  const clearTimeout = deps.clearTimeout || globalThis.clearTimeout.bind(globalThis);
  const setInterval = deps.setInterval || globalThis.setInterval.bind(globalThis);
  const clearInterval = deps.clearInterval || globalThis.clearInterval.bind(globalThis);
  const console = deps.console || globalThis.console;
  if (!state || !(state.snapshotsByKey instanceof Map) ||
      typeof makeKey !== 'function' || !document || typeof document.getElementById !== 'function' ||
      !BybitWsClient || !BybitAdapter || typeof BybitAdapter.intervalToMs !== 'function' ||
      typeof fmtPrice !== 'function' || !Date || typeof Date.now !== 'function' ||
      typeof setTimeout !== 'function' || typeof clearTimeout !== 'function' ||
      typeof setInterval !== 'function' || typeof clearInterval !== 'function' ||
      typeof loadAndAnalyze !== 'function' || !Number.isFinite(B1_FINALITY_SAFETY_LAG_MS) ||
      !Number.isFinite(POLL_INTERVAL_MS) || !console || typeof console.info !== 'function' ||
      (OKX_PREVIEW && (!okxTicker || typeof okxTicker.fresh !== 'function' || typeof okxTicker.status !== 'function'))) {
    throw new TypeError('Live data lifecycle dependencies incomplete');
  }
  let chart = null;
  // @ca-compat-body:start
    const LIVE_TICKER_STALE_MS = 10000;
    const LIVE_KLINE_STALE_MS = 30000;
    const LIVE_CONFIRM_RECONCILE_DELAY_MS = B1_FINALITY_SAFETY_LAG_MS + 250;
    function clearLiveDataState() {
      if (state.liveTickerTimer !== null) clearTimeout(state.liveTickerTimer);
      if (state.liveReconcileTimer !== null) clearTimeout(state.liveReconcileTimer);
      state.liveTickerTimer = null;
      state.liveReconcileTimer = null;
      state.liveTicker = null;
      state.liveKline = null;
      state.lastConfirmedCandleKey = null;
      state.lastCandleUpdate = { status: 'not-tested', atMs: null };
      const diag = document.getElementById('liveDiagnostics');
      if (diag) diag.textContent = 'Live-проверка: ожидание нового потока';
    }
    function renderLiveDiagnostics() {
      const el = document.getElementById('liveDiagnostics');
      if (!el) return;
      if (OKX_PREVIEW) {el.textContent='OKX · цена по WS, формирующаяся свеча по тикеру · OHLCV/закрытие сверяются через REST · '+okxTicker.status();return;}
      const symbol = state.symbol;
      const cached = state.snapshotsByKey.get(makeKey(symbol, state.interval));
      const rest = cached && cached.dataset ? cached.dataset.prices : null;
      const restPrice = rest && Number.isFinite(rest.tickerLastPrice) ? rest.tickerLastPrice : null;
      const ws = state.liveTicker && state.liveTicker.symbol === symbol ? state.liveTicker : null;
      const wsPrice = ws && Number.isFinite(ws.lastPrice) ? ws.lastPrice : null;
      const wsAge = ws && Number.isFinite(ws.receivedAtMs) ? Math.max(0, Date.now() - ws.receivedAtMs) : null;
      const tickerEntry = BybitWsClient.state && BybitWsClient.state.tickerBySymbol instanceof Map
        ? BybitWsClient.state.tickerBySymbol.get(symbol) : null;
      const tickerState = tickerEntry && tickerEntry.ready && tickerEntry.state ? tickerEntry.state : null;
      const tickerPrice = (key) => {
        const value = Number(tickerState && tickerState[key]);
        return Number.isFinite(value) && value > 0 ? fmtPrice(value) : 'нет';
      };
      const candle = chart && chart.candles.length ? chart.candles[chart.candles.length - 1] : null;
      const eligible = Boolean(candle && chart.candles.length - 1 >= chart.closedCount);
      const delta = wsPrice !== null && restPrice !== null ? wsPrice - restPrice : null;
      const parts = [
        'REST ticker ' + (restPrice === null ? 'нет' : fmtPrice(restPrice)),
        'WS Last ' + (wsPrice === null ? 'нет' : fmtPrice(wsPrice)),
        'Mark ' + tickerPrice('markPrice'),
        'Index ' + tickerPrice('indexPrice'),
        'Δ WS−REST ' + (delta === null ? '—' : (delta > 0 ? '+' : '') + fmtPrice(delta)),
        'WS event age ' + (wsAge === null ? '—' : (wsAge / 1000).toFixed(1) + 'с'),
        'свеча ' + (eligible ? 'FORMING' : candle ? 'CLOSED/NO-FORMING' : 'NONE'),
        'OHLC ' + (candle ? [candle.open,candle.high,candle.low,candle.close].map(fmtPrice).join('/') : '—'),
        'ticker→свеча ' + (state.lastCandleUpdate ? state.lastCandleUpdate.status : '—')
      ];
      el.textContent = parts.join(' · ');
    }
    function freshLiveTicker(symbol = state.symbol) {
      if (OKX_PREVIEW) {
        const d=state.snapshotsByKey.get(makeKey(symbol,state.interval))?.dataset;
        return okxTicker.fresh(symbol,state.interval,d?.tickerStatus?.timeMs||0);
      }
      const item = state.liveTicker;
      const wsState = BybitWsClient.state;
      const tickerTopic = `tickers.${symbol}`;
      const entry = wsState && wsState.tickerBySymbol instanceof Map
        ? wsState.tickerBySymbol.get(symbol) : null;
      const streamReady = Boolean(wsState && wsState.status === 'open' &&
        wsState.confirmedTopics.has(tickerTopic) && entry && entry.ready &&
        item && item.connGen === wsState.connGen && item.recoveryGen === wsState.recoveryGen);
      const currentKline = state.liveKline;
      const tickerBehindKline = Boolean(currentKline && currentKline.symbol === symbol &&
        currentKline.interval === state.interval && currentKline.connGen === (wsState && wsState.connGen) &&
        currentKline.recoveryGen === (wsState && wsState.recoveryGen) &&
        Number.isSafeInteger(currentKline.providerEventTimeMs) &&
        (!Number.isSafeInteger(item && item.providerEventTimeMs) ||
          item.providerEventTimeMs < currentKline.providerEventTimeMs));
      return streamReady && !tickerBehindKline && item && item.symbol === symbol && Number.isFinite(item.lastPrice) &&
        item.lastPrice > 0 && Number.isFinite(item.receivedAtMs) &&
        Date.now() - item.receivedAtMs <= LIVE_TICKER_STALE_MS ? item : null;
    }
    function isOlderProviderEvent(candidateTimeMs, referenceTimeMs) {
      return Number.isSafeInteger(candidateTimeMs) && Number.isSafeInteger(referenceTimeMs) &&
        candidateTimeMs < referenceTimeMs;
    }
    function renderLivePrice(updateChart = true) {
      const live = freshLiveTicker();
      const cached = state.snapshotsByKey.get(makeKey(state.symbol, state.interval));
      const restPrices = cached && cached.dataset ? cached.dataset.prices : null;
      let displayPrice = null;
      let sourceText = 'Источник цены: —';
      let sourceClass = 'meta';
      if (live) {
        displayPrice = live.lastPrice;
        const ageMs = Math.max(0, Date.now() - live.receivedAtMs);
        sourceText = `Источник цены: ${OKX_PREVIEW?'OKX WS Last':'Bybit WS Last (lastPrice)'} · ${ageMs < 1000 ? ageMs + ' мс' : (ageMs / 1000).toFixed(1) + ' с'}`;
        sourceClass = 'meta status-ok';
      } else if (restPrices && Number.isFinite(restPrices.currentMarketPrice)) {
        displayPrice = restPrices.currentMarketPrice;
        const wsStale = OKX_PREVIEW || (state.liveTicker && state.liveTicker.symbol === state.symbol);
        sourceText = `Источник цены: ${restPrices.currentPriceSource || 'Bybit REST'}${wsStale ? ' · WS устарел' : ''}`;
        sourceClass = wsStale ? 'meta status-warn' : 'meta status-ok';
      } else if (state.liveTicker && state.liveTicker.symbol === state.symbol) {
        displayPrice = state.liveTicker.lastPrice;
        sourceText = 'Источник цены: '+(OKX_PREVIEW?'OKX':'Bybit')+' WS lastPrice · УСТАРЕЛ';
        sourceClass = 'meta status-warn';
      }
      if (displayPrice !== null) document.getElementById('livePrice').textContent = fmtPrice(displayPrice);
      document.getElementById('priceSourceLabel').textContent = sourceText;
      document.getElementById('priceSourceLabel').className = sourceClass;
      if (updateChart && displayPrice !== null) chart.updateMarketPrice(displayPrice);
    }
    function scheduleLiveRestReconciliation(delayMs, reason) {
      if (state.liveReconcileTimer !== null) return;
      const symbol = state.symbol;
      const interval = state.interval;
      state.liveReconcileTimer = setTimeout(() => {
        state.liveReconcileTimer = null;
        if (symbol !== state.symbol || interval !== state.interval) return;
        console.info('[CryptoAnalyst][B1-D] REST reconciliation:', reason);
        loadAndAnalyze(false);
      }, Math.max(0, delayMs));
    }
    function handleLiveTicker(event) {
      const wsState = BybitWsClient.state;
      if (!event || !wsState || event.connGen !== wsState.connGen ||
          event.recoveryGen !== wsState.recoveryGen ||
          event.symbol !== state.symbol || !Number.isFinite(event.lastPrice) || event.lastPrice <= 0) return;
      const newerKline = freshLiveKline(event.symbol, state.interval);
      if (newerKline && (!Number.isSafeInteger(event.providerEventTimeMs) ||
          isOlderProviderEvent(event.providerEventTimeMs, newerKline.providerEventTimeMs))) {
        state.lastCandleUpdate = { status: 'DROPPED_OLDER_TICKER_EVENT', atMs: Date.now() };
        renderLiveDiagnostics();
        return;
      }
      state.liveTicker = event;
      renderLivePrice(true);
      // The validated last-traded price is also used to animate the current
      // forming candle; volume and analytical candle finality remain untouched.
      const candleUpdated = chart.updateFormingCandleFromTicker(event.lastPrice);
      state.lastCandleUpdate = {
        status: candleUpdated ? 'UPDATED' : (chart.candles.length && chart.candles.length - 1 < chart.closedCount ? 'BLOCKED_CLOSED' : 'UNCHANGED_OR_NO_FORMING'),
        atMs: Date.now()
      };
      renderLiveDiagnostics();
      if (state.liveTickerTimer !== null) clearTimeout(state.liveTickerTimer);
      state.liveTickerTimer = setTimeout(() => {
        state.liveTickerTimer = null;
        renderLivePrice(true);
      }, LIVE_TICKER_STALE_MS + 25);
    }
    function freshLiveKline(symbol = state.symbol, interval = state.interval, dataset = null) {
      if (OKX_PREVIEW) return null;
      const item = state.liveKline;
      const wsState = BybitWsClient.state;
      const topic = `kline.${interval}.${symbol}`;
      const streamReady = Boolean(wsState && wsState.status === 'open' &&
        item && wsState.connGen === item.connGen && wsState.recoveryGen === item.recoveryGen &&
        wsState.confirmedTopics.has(topic));
      if (!streamReady || !item || item.symbol !== symbol || item.interval !== interval ||
          !item.candle || !Number.isSafeInteger(item.providerEventTimeMs) ||
          !Number.isSafeInteger(item.receivedAtMs) ||
          Date.now() - item.receivedAtMs > LIVE_KLINE_STALE_MS) return null;
      if (dataset) {
        // Without provider time there is no safe ordering between the REST
        // snapshot and this WS event, so do not replay it over the REST data.
        if (!Number.isSafeInteger(dataset.providerServerTimeMs)) return null;
        if (item.providerEventTimeMs <= dataset.providerServerTimeMs) {
          state.liveKline = null;
          return null;
        }
      }
      return item;
    }
    function reapplyLiveKlineAfterRest(dataset) {
      if (!dataset) return null;
      const live = freshLiveKline(dataset.symbol, dataset.interval, dataset);
      if (!live) return null;
      const result = chart.upsertLiveCandle(live.candle, BybitAdapter.intervalToMs(dataset.interval));
      if (result.status === 'older' || result.status === 'closed-candle') {
        state.liveKline = null;
        return result;
      }
      if (['invalid', 'no-base', 'unconfirmed-predecessor', 'conflict', 'gap'].includes(result.status)) {
        state.liveKline = null;
        scheduleLiveRestReconciliation(0, 'WS kline replay after REST requires reconciliation: ' + result.status);
        return result;
      }
      state.lastCandleUpdate = { status: 'WS_KLINE_REAPPLIED_' + result.status.toUpperCase(), atMs: Date.now() };
      return result;
    }
    function handleLiveKline(event) {
      const wsState = BybitWsClient.state;
      if (!event || !wsState || event.connGen !== wsState.connGen ||
          event.recoveryGen !== wsState.recoveryGen ||
          event.symbol !== state.symbol || event.interval !== state.interval) return;
      if (!event.valid || !event.candle) {
        // A malformed stream event breaks confidence in the cached WS candle.
        // Do not replay an earlier candle over the REST snapshot while reconciling.
        state.liveKline = null;
        scheduleLiveRestReconciliation(0, event.reason || 'invalid WebSocket kline');
        return;
      }
      const previousKline = state.liveKline;
      if (previousKline && previousKline.connGen === event.connGen &&
          previousKline.recoveryGen === event.recoveryGen &&
          previousKline.symbol === event.symbol && previousKline.interval === event.interval &&
          previousKline.candle && previousKline.candle.ts === event.candle.ts &&
          Number.isSafeInteger(previousKline.providerEventTimeMs) &&
          Number.isSafeInteger(event.providerEventTimeMs) &&
          event.providerEventTimeMs < previousKline.providerEventTimeMs) {
        // Do not let an out-of-order event-time update roll back the latest
        // forming OHLCV state for the same candle.
        return;
      }
      const stepMs = BybitAdapter.intervalToMs(event.interval);
      const result = chart.upsertLiveCandle(event.candle, stepMs);
      if (['invalid', 'no-base', 'older', 'closed-candle', 'unconfirmed-predecessor', 'conflict', 'gap'].includes(result.status)) {
        // An out-of-order older event does not invalidate the latest accepted cache.
        // Structural conflicts and gaps do: REST must rebuild a trusted candle state.
        if (result.status !== 'older') state.liveKline = null;
        scheduleLiveRestReconciliation(0, 'WebSocket kline requires REST reconciliation: ' + result.status);
        return;
      }
      if (Number.isSafeInteger(event.providerEventTimeMs) && Number.isSafeInteger(event.receivedAtMs)) {
        state.liveKline = Object.freeze({
          symbol: event.symbol,
          interval: event.interval,
          candle: event.candle,
          providerEventTimeMs: event.providerEventTimeMs,
          receivedAtMs: event.receivedAtMs,
          connGen: event.connGen,
          recoveryGen: event.recoveryGen
        });
      }
      const newerTicker = freshLiveTicker(event.symbol);
      if (!event.candle.confirmed && newerTicker &&
          isOlderProviderEvent(event.providerEventTimeMs, newerTicker.providerEventTimeMs)) {
        chart.updateFormingCandleFromTicker(newerTicker.lastPrice);
      }
      if (event.candle.confirmed) {
        const key = `${event.symbol}:${event.interval}:${event.candle.ts}`;
        if (state.lastConfirmedCandleKey !== key) {
          state.lastConfirmedCandleKey = key;
          scheduleLiveRestReconciliation(LIVE_CONFIRM_RECONCILE_DELAY_MS, 'confirmed candle ' + key);
        }
      }
    }
    function startPeriodicPoll() {
      if (state.timerId !== null) clearInterval(state.timerId);
      state.timerId = setInterval(() => loadAndAnalyze(false), POLL_INTERVAL_MS);
    }
    function stopPeriodicPoll() {
      if (state.timerId !== null) clearInterval(state.timerId);
      state.timerId = null;
    }
  // @ca-compat-body:end
  function setChart(instance) {
    if (!instance || typeof instance.updateMarketPrice !== 'function' ||
        typeof instance.updateFormingCandleFromTicker !== 'function' ||
        typeof instance.upsertLiveCandle !== 'function') throw new TypeError('Live data lifecycle chart required');
    chart = instance;
  }
  return Object.freeze({
    LIVE_TICKER_STALE_MS, LIVE_KLINE_STALE_MS, LIVE_CONFIRM_RECONCILE_DELAY_MS,
    clearLiveDataState, renderLiveDiagnostics, freshLiveTicker, isOlderProviderEvent,
    renderLivePrice, scheduleLiveRestReconciliation, handleLiveTicker, freshLiveKline,
    reapplyLiveKlineAfterRest, handleLiveKline, startPeriodicPoll, stopPeriodicPoll, setChart
  });
}

module.exports = { createLiveDataLifecycle };
