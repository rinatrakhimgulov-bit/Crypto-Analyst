'use strict';

function createApplicationStartupController({
  initializeAuth,
  initializeJournal,
  onJournalError,
  loadAndAnalyze,
  startPeriodicPoll,
  stopPeriodicPoll,
  okxPreview,
  okxTicker,
  bybitWsClient,
  getMarket
} = {}) {
  if (typeof initializeAuth !== 'function' ||
      typeof initializeJournal !== 'function' ||
      typeof onJournalError !== 'function' ||
      typeof loadAndAnalyze !== 'function' ||
      typeof startPeriodicPoll !== 'function' ||
      typeof stopPeriodicPoll !== 'function' ||
      typeof okxPreview !== 'boolean' ||
      typeof getMarket !== 'function' ||
      (okxPreview && (!okxTicker || typeof okxTicker.start !== 'function' || typeof okxTicker.stop !== 'function')) ||
      (!okxPreview && (!bybitWsClient || typeof bybitWsClient.start !== 'function' || typeof bybitWsClient.stop !== 'function'))) {
    throw new TypeError('APPLICATION_STARTUP_DEPS');
  }

  let initialized = false;
  let started = false;

  function initialize() {
    if (initialized) return false;
    initializeAuth();
    try {
      const result = initializeJournal();
      if (result && typeof result.catch === 'function') result.catch(onJournalError);
    } catch (error) {
      onJournalError(error);
    }
    initialized = true;
    return true;
  }

  function start() {
    if (started) return false;
    if (!initialized) throw new Error('APPLICATION_STARTUP_NOT_INITIALIZED');
    const market = getMarket();
    if (!market || typeof market.symbol !== 'string' || typeof market.interval !== 'string') {
      throw new TypeError('APPLICATION_STARTUP_MARKET');
    }

    let pollAttempted = false;
    let streamAttempted = false;
    try {
      loadAndAnalyze(true);
      pollAttempted = true;
      startPeriodicPoll();
      streamAttempted = true;
      if (okxPreview) okxTicker.start(market.symbol, market.interval);
      else bybitWsClient.start(market.symbol, market.interval);
      started = true;
      return true;
    } catch (error) {
      if (streamAttempted) {
        try {
          if (okxPreview) okxTicker.stop();
          else bybitWsClient.stop(true);
        } catch (_) {}
      }
      if (pollAttempted) {
        try { stopPeriodicPoll(); } catch (_) {}
      }
      throw error;
    }
  }

  function stop() {
    if (!started) return false;
    try {
      stopPeriodicPoll();
    } finally {
      if (okxPreview) okxTicker.stop();
      else bybitWsClient.stop(true);
      started = false;
    }
    return true;
  }

  return Object.freeze({
    initialize,
    start,
    stop,
    isInitialized: () => initialized,
    isStarted: () => started
  });
}

module.exports = { createApplicationStartupController };
