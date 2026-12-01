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
  resetStageBMtf,
  loadAndAnalyze,
  freshLiveTicker,
  renderLivePrice,
  scheduleLiveRestReconciliation,
  intervalToMs,
  createMarketSelectionController,
  createMarketLifecycleController,
  createOkxLiveTickController,
  createChartControlsController
} = {}) {
  if (!document || typeof document.getElementById !== 'function' ||
      typeof document.querySelectorAll !== 'function' ||
      !window || !state || !chart || typeof makeKey !== 'function' ||
      typeof okxPreview !== 'boolean' ||
      typeof resetStageBMtf !== 'function' || typeof loadAndAnalyze !== 'function' ||
      typeof freshLiveTicker !== 'function' || typeof renderLivePrice !== 'function' ||
      typeof scheduleLiveRestReconciliation !== 'function' || typeof intervalToMs !== 'function' ||
      [createMarketSelectionController, createMarketLifecycleController,
        createOkxLiveTickController, createChartControlsController].some(fn => typeof fn !== 'function') ||
      (okxPreview && (!okxTicker || typeof okxTicker.start !== 'function' || typeof okxTicker.stop !== 'function')) ||
      (!okxPreview && (!bybitWsClient || typeof bybitWsClient.attachLifecycle !== 'function'))) {
    throw new TypeError('APPLICATION_BOOTSTRAP_DEPS');
  }

  const symbolSegment = document.getElementById('symbolSeg');
  const timeframeSegment = document.getElementById('tfSeg');
  if (!symbolSegment || typeof symbolSegment.addEventListener !== 'function' ||
      typeof symbolSegment.removeEventListener !== 'function' ||
      !timeframeSegment || typeof timeframeSegment.addEventListener !== 'function' ||
      typeof timeframeSegment.removeEventListener !== 'function') {
    throw new TypeError('APPLICATION_BOOTSTRAP_MARKET_CONTROLS');
  }

  const chartControlsController = createChartControlsController({ document, chart });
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
    resetStageBMtf,
    loadAndAnalyze,
    okxPreview,
    okxTicker,
    bybitWsClient
  });
  let marketLifecycleController = null;
  if (okxPreview) {
    marketLifecycleController = createMarketLifecycleController({
      document, window, state, loadAndAnalyze, okxTicker
    });
  }

  function selectChartMarket(nextSymbol, nextTimeframe) {
    const symbolButtons = [...document.querySelectorAll('#symbolSeg button')];
    const timeframeButtons = [...document.querySelectorAll('#tfSeg button')];
    const symbolButton = symbolButtons.find(button => button.dataset.symbol === nextSymbol);
    const timeframeButton = timeframeButtons.find(button => button.dataset.tf === nextTimeframe);
    if (!symbolButton || !timeframeButton) return false;
    const changed = marketSelectionController.select(nextSymbol, nextTimeframe);
    if (!changed) return false;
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

  let attached = false;
  function attach() {
    if (attached) return false;
    chartControlsController.attach();
    symbolSegment.addEventListener('click', onSymbolClick);
    timeframeSegment.addEventListener('click', onTimeframeClick);
    if (okxPreview) marketLifecycleController.attach();
    else bybitWsClient.attachLifecycle();
    window.__BplusSelectChartMarket = selectChartMarket;
    attached = true;
    return true;
  }

  function detach() {
    if (!attached) return false;
    chartControlsController.detach();
    symbolSegment.removeEventListener('click', onSymbolClick);
    timeframeSegment.removeEventListener('click', onTimeframeClick);
    if (okxPreview) marketLifecycleController.detach();
    else if (typeof bybitWsClient.detachLifecycle === 'function') bybitWsClient.detachLifecycle();
    if (window.__BplusSelectChartMarket === selectChartMarket) delete window.__BplusSelectChartMarket;
    attached = false;
    return true;
  }

  return Object.freeze({
    attach,
    detach,
    isAttached: () => attached,
    selectChartMarket,
    chartControlsController,
    okxLiveTickController,
    marketSelectionController,
    marketLifecycleController
  });
}

module.exports = { createApplicationBootstrap };
