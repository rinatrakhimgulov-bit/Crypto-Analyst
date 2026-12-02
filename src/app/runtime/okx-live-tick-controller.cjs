'use strict';

// Routes validated OKX ticker events into the existing live-price and forming-candle path.
// The controller does not own the socket, freshness policy, REST transport, or chart rendering.
function createOkxLiveTickController({
  state,
  chart,
  makeKey,
  intervalToMs,
  freshLiveTicker,
  renderLivePrice,
  scheduleLiveRestReconciliation
} = {}) {
  if (!state || typeof state.symbol !== 'string' || typeof state.interval !== 'string' ||
      !state.snapshotsByKey || typeof state.snapshotsByKey.get !== 'function' ||
      !chart || !Array.isArray(chart.candles) ||
      typeof chart.updateFormingCandleFromTicker !== 'function' ||
      [makeKey, intervalToMs, freshLiveTicker, renderLivePrice, scheduleLiveRestReconciliation].some(fn => typeof fn !== 'function')) {
    throw new TypeError('OKX_LIVE_TICK_DEPS');
  }

  function applyFormingTicker(tick) {
    if (!tick || tick.symbol !== state.symbol || tick.interval !== state.interval) return false;
    const dataset = state.snapshotsByKey.get(makeKey(state.symbol, state.interval))?.dataset;
    if (dataset?.source !== 'OKX' || dataset.qualityReport?.status !== 'VALID') return false;
    const candle = chart.candles.at(-1);
    const stepMs = intervalToMs(state.interval);
    if (!candle || !stepMs || tick.providerEventTimeMs < candle.ts) return false;
    if (tick.providerEventTimeMs >= candle.ts + stepMs) {
      const boundary = Math.floor(tick.providerEventTimeMs / stepMs) * stepMs;
      const key = 'okx:' + state.symbol + ':' + state.interval + ':' + boundary;
      if (state.lastConfirmedCandleKey !== key) {
        state.lastConfirmedCandleKey = key;
        scheduleLiveRestReconciliation(1000, 'OKX candle boundary');
      }
      return false;
    }
    return chart.updateFormingCandleFromTicker(tick.lastPrice);
  }

  function handleTick(tick) {
    if (!tick || tick.symbol !== state.symbol || tick.interval !== state.interval) return;
    state.liveTicker = tick;
    const fresh = freshLiveTicker();
    if (!fresh) return;
    renderLivePrice(true);
    applyFormingTicker(fresh);
  }

  return Object.freeze({ handleTick, applyFormingTicker });
}

module.exports = { createOkxLiveTickController };
