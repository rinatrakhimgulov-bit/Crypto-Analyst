'use strict';

// Host-injected transport, clock, admission, analysis and presentation dependencies.
function createLoadAndAnalyze(deps) {
  if (!deps || typeof deps !== 'object') throw new TypeError('Load dependencies required');
  const { state, AbortController, makeKey, BybitWsClient, clearDisplayForNewInstrument, setRestStatus, selectedMarketAdapter, B1DataContract, B1QualityValidator, B1_QUALITY_POLICY, Date, BasicAnalyticsEngine, renderSuccess, journalAutoCaptureObservation, renderError } = deps;
  if (!state || !(state.snapshotsByKey instanceof Map) ||
      typeof AbortController !== 'function' ||
      !BybitWsClient || typeof BybitWsClient.notifyRestSynced !== 'function' ||
      !selectedMarketAdapter || typeof selectedMarketAdapter.fetchMarketSnapshot !== 'function' ||
      !B1DataContract || typeof B1DataContract.toSnapshot !== 'function' ||
      !B1QualityValidator || typeof B1QualityValidator.validate !== 'function' ||
      !B1_QUALITY_POLICY || !Date || typeof Date.now !== 'function' ||
      !BasicAnalyticsEngine || typeof BasicAnalyticsEngine.analyze !== 'function' ||
      [makeKey,clearDisplayForNewInstrument,setRestStatus,renderSuccess,journalAutoCaptureObservation,renderError].some(fn=>typeof fn !== 'function')) {
    throw new TypeError('Load dependencies incomplete');
  }
// @ca-compat-body:start
    async function loadAndAnalyze(isInstrumentSwitch = false, syncMeta = null) {
      if (state.activeController) {
        state.activeController.abort(new Error('Заменён более новым запросом'));
      }

      const controller = new AbortController();
      state.activeController = controller;
      const reqId = ++state.requestSeq;
      const reqSymbol = state.symbol;
      const reqInterval = state.interval;
      const hasCached = state.snapshotsByKey.has(makeKey(reqSymbol, reqInterval));

      const wsState = BybitWsClient.state;
      let resolvedSyncMeta = null;
      if (syncMeta && typeof syncMeta === 'object' && syncMeta.syncReqId) {
        resolvedSyncMeta = {
          recoveryGen: syncMeta.recoveryGen,
          syncReqId: syncMeta.syncReqId
        };
      } else if (
        !isInstrumentSwitch &&
        wsState &&
        wsState.recovering &&
        wsState.activeSyncReqId &&
        wsState.symbol === reqSymbol &&
        wsState.interval === reqInterval
      ) {
        resolvedSyncMeta = {
          recoveryGen: wsState.recoveryGen,
          syncReqId: wsState.activeSyncReqId
        };
      }

      if (resolvedSyncMeta) {
        state.pendingSyncToken = {
          reqId,
          recoveryGen: resolvedSyncMeta.recoveryGen,
          syncReqId: resolvedSyncMeta.syncReqId
        };
      } else if (state.pendingSyncToken && state.pendingSyncToken.reqId !== reqId) {
        state.pendingSyncToken = null;
      }

      if (isInstrumentSwitch) {
        clearDisplayForNewInstrument(reqSymbol, reqInterval, hasCached);
      } else {
        setRestStatus('обновление...', 'status-warn');
      }

      try {
        const dataset = await selectedMarketAdapter.fetchMarketSnapshot(reqSymbol, reqInterval, controller.signal, 400);
        dataset.canonicalSnapshot = B1DataContract.toSnapshot(dataset);
        dataset.qualityReport = B1QualityValidator.validate(dataset.canonicalSnapshot, B1_QUALITY_POLICY, Date.now()).report;

        if (reqId !== state.requestSeq || reqSymbol !== state.symbol || reqInterval !== state.interval) {
          return;
        }

        const analysis = BasicAnalyticsEngine.analyze(dataset);
        analysis.closedCandlesRef = dataset.closedCandles;
        state.snapshotsByKey.set(makeKey(reqSymbol, reqInterval), {
          symbol: reqSymbol,
          interval: reqInterval,
          dataset,
          analysis
        });
        renderSuccess(dataset, analysis);
        // Capture only a completed, current REST analysis cycle; stale/error paths never auto-record.
        await journalAutoCaptureObservation();

        const syncToken = state.pendingSyncToken;
        if (syncToken && syncToken.reqId === reqId) {
          state.pendingSyncToken = null;
          BybitWsClient.notifyRestSynced(syncToken);
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return;
        }
        if (reqId !== state.requestSeq || reqSymbol !== state.symbol || reqInterval !== state.interval) {
          return;
        }
        if (state.pendingSyncToken && state.pendingSyncToken.reqId === reqId) {
          state.pendingSyncToken = null;
        }
        renderError(reqSymbol, reqInterval, err && err.message ? err.message : 'Ошибка загрузки');
      } finally {
        if (state.activeController === controller) {
          state.activeController = null;
        }
      }
    }

    // =========================================================================
// @ca-compat-body:end
  return loadAndAnalyze;
}
module.exports = { createLoadAndAnalyze };
