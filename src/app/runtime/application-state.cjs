'use strict';

// Each host owns an isolated state object and cache.
function createApplicationState() {
// @ca-compat-body:start
    const state = {
      symbol: 'BTCUSDT',
      interval: '240',
      activeController: null,
      requestSeq: 0,
      pendingSyncToken: null,
      snapshotsByKey: new Map(),
      timerId: null,
      selfTestRunning: false,
      liveTicker: null,
      liveKline: null,
      liveTickerTimer: null,
      liveReconcileTimer: null,
      lastConfirmedCandleKey: null,
      lastCandleUpdate: { status: 'not-tested', atMs: null }
    };
// @ca-compat-body:end
  return state;
}
module.exports = { createApplicationState };
