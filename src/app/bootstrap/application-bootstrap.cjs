'use strict';

// Single UI composition root for the market workspace controllers.
// It composes existing services; it does not own analytics, transport or persistence.
function createApplicationBootstrap({
  document,
  window,
  state,
  chart,
  makeKey,
  okxPreview,
  okxTicker,
  bybitWsClient,
  stageBMtfController,
  loadAndAnalyze,
  freshLiveTicker,
  renderLivePrice,
  scheduleLiveRestReconciliation,
  intervalToMs,
  createMarketSelectionController,
  createMarketLifecycleController,
  createBybitLiveHooksController,
  bybitHooks,
  runStageBMtf,
  createApplicationStartupController,
  initializeAuth,
  initializeJournal,
  onJournalError,
  startPeriodicPoll,
  stopPeriodicPoll,
  createOkxLiveTickController,
  createChartControlsController
} = {}) {
  if (!document || typeof document.getElementById !== 'function' ||
      typeof document.querySelectorAll !== 'function' || typeof document.createElement !== 'function' ||
      !window || typeof window.addEventListener !== 'function' || typeof window.removeEventListener !== 'function' || !state || !chart || typeof makeKey !== 'function' ||
      typeof okxPreview !== 'boolean' ||
      !stageBMtfController || typeof stageBMtfController.reset !== 'function' ||
      typeof stageBMtfController.run !== 'function' || typeof loadAndAnalyze !== 'function' ||
      typeof freshLiveTicker !== 'function' || typeof renderLivePrice !== 'function' ||
      typeof scheduleLiveRestReconciliation !== 'function' || typeof intervalToMs !== 'function' ||
      typeof createApplicationStartupController !== 'function' || typeof initializeAuth !== 'function' ||
      typeof initializeJournal !== 'function' || typeof onJournalError !== 'function' ||
      typeof startPeriodicPoll !== 'function' || typeof stopPeriodicPoll !== 'function' ||
      [createMarketSelectionController, createMarketLifecycleController,
        createOkxLiveTickController, createChartControlsController].some(fn => typeof fn !== 'function') ||
      (okxPreview && (!okxTicker || typeof okxTicker.start !== 'function' || typeof okxTicker.stop !== 'function')) ||
      (!okxPreview && (!bybitWsClient || typeof bybitWsClient.attachLifecycle !== 'function' ||
        typeof createBybitLiveHooksController !== 'function' || !bybitHooks))) {
    throw new TypeError('APPLICATION_BOOTSTRAP_DEPS');
  }

  const symbolSegment = document.getElementById('symbolSeg');
  const timeframeSegment = document.getElementById('tfSeg');
  const stageBMtfButton = document.getElementById('stageBMtfBtn');
  if (!symbolSegment || typeof symbolSegment.addEventListener !== 'function' ||
      typeof symbolSegment.removeEventListener !== 'function' || typeof symbolSegment.appendChild !== 'function' ||
      typeof symbolSegment.removeChild !== 'function' ||
      !timeframeSegment || typeof timeframeSegment.addEventListener !== 'function' ||
      typeof timeframeSegment.removeEventListener !== 'function' ||
      !stageBMtfButton || typeof stageBMtfButton.addEventListener !== 'function' ||
      typeof stageBMtfButton.removeEventListener !== 'function') {
    throw new TypeError('APPLICATION_BOOTSTRAP_MARKET_CONTROLS');
  }

  const chartControlsController = createChartControlsController({ document, chart, onRefresh: () => loadAndAnalyze(false) });
  const okxLiveTickController = createOkxLiveTickController({
    state,
    chart,
    makeKey,
    intervalToMs,
    freshLiveTicker,
    renderLivePrice,
    scheduleLiveRestReconciliation
  });
  const marketSelectionController = createMarketSelectionController({
    state,
    chart,
    resetStageBMtf: () => stageBMtfController.reset(),
    loadAndAnalyze,
    okxPreview,
    okxTicker,
    bybitWsClient
  });
  let marketLifecycleController = null;
  let bybitLiveHooksController = null;
  if (okxPreview) {
    marketLifecycleController = createMarketLifecycleController({
      document, window, state, loadAndAnalyze, okxTicker
    });
  } else {
    bybitLiveHooksController = createBybitLiveHooksController({ client: bybitWsClient, hooks: bybitHooks });
  }

  const startupController = createApplicationStartupController({
    initializeAuth, initializeJournal, onJournalError, loadAndAnalyze,
    startPeriodicPoll, stopPeriodicPoll, okxPreview, okxTicker, bybitWsClient,
    getMarket: () => ({ symbol: state.symbol, interval: state.interval })
  });

  let dynamicSymbolButton = null;
  function selectChartMarket(nextSymbol, nextTimeframe) {
    if (typeof nextSymbol !== 'string' || !/^[A-Z0-9]+USDT$/.test(nextSymbol) ||
        !['60', '240', 'D'].includes(nextTimeframe)) return false;
    const timeframeButtons = [...document.querySelectorAll('#tfSeg button')];
    const timeframeButton = timeframeButtons.find(button => button.dataset.tf === nextTimeframe);
    if (!timeframeButton) return false;
    let symbolButtons = [...document.querySelectorAll('#symbolSeg button')];
    let symbolButton = symbolButtons.find(button => button.dataset.symbol === nextSymbol);
    if (!symbolButton) {
      if (dynamicSymbolButton && dynamicSymbolButton.parentNode === symbolSegment) {
        symbolSegment.removeChild(dynamicSymbolButton);
      }
      symbolButton = document.createElement('button');
      symbolButton.type = 'button';
      symbolButton.dataset.symbol = nextSymbol;
      symbolButton.textContent = nextSymbol;
      symbolSegment.appendChild(symbolButton);
      dynamicSymbolButton = symbolButton;
      symbolButtons = [...document.querySelectorAll('#symbolSeg button')];
    }
    const unchanged = state.symbol === nextSymbol && state.interval === nextTimeframe;
    const changed = unchanged ? false : marketSelectionController.select(nextSymbol, nextTimeframe);
    if (!changed && !unchanged) return false;
    symbolButtons.forEach(button => button.classList.toggle('active', button === symbolButton));
    timeframeButtons.forEach(button => button.classList.toggle('active', button === timeframeButton));
    return true;
  }

  function onSymbolClick(event) {
    const button = event && event.target && typeof event.target.closest === 'function'
      ? event.target.closest('button[data-symbol]') : null;
    if (button) selectChartMarket(button.dataset.symbol, state.interval);
  }
  function onTimeframeClick(event) {
    const button = event && event.target && typeof event.target.closest === 'function'
      ? event.target.closest('button[data-tf]') : null;
    if (button) selectChartMarket(state.symbol, button.dataset.tf);
  }
  function onStageBMtfClick() { return stageBMtfController.run(); }

  function onScannerOpen(event) {
    const detail = event && event.detail;
    if (!detail || typeof detail.symbol !== 'string' || typeof detail.interval !== 'string') return false;
    return selectChartMarket(detail.symbol, detail.interval);
  }

  let attached = false;
  function attach() {
    if (attached) return false;
    chartControlsController.attach();
    symbolSegment.addEventListener('click', onSymbolClick);
    timeframeSegment.addEventListener('click', onTimeframeClick);
    stageBMtfButton.addEventListener('click', onStageBMtfClick);
    window.addEventListener('ca-scan-open', onScannerOpen);
    if (okxPreview) marketLifecycleController.attach();
    else {
      bybitLiveHooksController.attach();
      bybitWsClient.attachLifecycle();
    }
    window.__BplusSelectChartMarket=selectChartMarket;
    attached = true;
    return true;
  }

  function detach() {
    if (!attached) return false;
    chartControlsController.detach();
    symbolSegment.removeEventListener('click', onSymbolClick);
    timeframeSegment.removeEventListener('click', onTimeframeClick);
    stageBMtfButton.removeEventListener('click', onStageBMtfClick);
    window.removeEventListener('ca-scan-open', onScannerOpen);
    if (okxPreview) marketLifecycleController.detach();
    else {
      if (typeof bybitWsClient.detachLifecycle === 'function') bybitWsClient.detachLifecycle();
      bybitLiveHooksController.detach();
    }
    if (window.__BplusSelectChartMarket === selectChartMarket) delete window.__BplusSelectChartMarket;
    attached = false;
    return true;
  }

  return Object.freeze({
    initialize: startupController.initialize,
    start: startupController.start,
    stop: startupController.stop,
    attach,
    detach,
    isAttached: () => attached,
    selectChartMarket,
    chartControlsController,
    okxLiveTickController,
    marketSelectionController,
    marketLifecycleController,
    bybitLiveHooksController,
    startupController,
    stageBMtfController
  });
}

module.exports = { createApplicationBootstrap };
