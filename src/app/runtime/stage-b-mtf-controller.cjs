'use strict';

function createStageBMtfController(deps = {}) {
  const {
    document, state, AbortController: AbortControllerCtor, StageBMtfProbe, B1MtfEngine,
    selectedMarketAdapter, B2CausalSwingEngine, B2BSwingSequenceEngine,
    B2CSwingStructureEngine, B2FMtfStructureConfluenceEngine,
    B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B1DataContract, B1QualityValidator,
    B1_QUALITY_POLICY, B1_FINALITY_SAFETY_LAG_MS, renderKvRows
  } = deps;
  const DateCtor = deps.Date || globalThis.Date;

  if (!document || typeof document.getElementById !== 'function' ||
      !state || typeof state.symbol !== 'string' ||
      typeof AbortControllerCtor !== 'function' ||
      !StageBMtfProbe || typeof StageBMtfProbe.run !== 'function' ||
      !B1MtfEngine || typeof B1MtfEngine.fetchAndAssemble !== 'function' ||
      !selectedMarketAdapter ||
      !B2CausalSwingEngine || typeof B2CausalSwingEngine.analyze !== 'function' ||
      !B2BSwingSequenceEngine || typeof B2BSwingSequenceEngine.analyze !== 'function' ||
      !B2CSwingStructureEngine || typeof B2CSwingStructureEngine.analyze !== 'function' ||
      !B2FMtfStructureConfluenceEngine || typeof B2FMtfStructureConfluenceEngine.analyze !== 'function' ||
      !B2_POLICY_A || !B2_POLICY_B || !B2_POLICY_C ||
      !B1DataContract || typeof B1DataContract.VERSION !== 'string' ||
      !B1QualityValidator || typeof B1QualityValidator.VERSION !== 'string' ||
      !B1_QUALITY_POLICY || typeof B1_QUALITY_POLICY.version !== 'string' ||
      !Number.isFinite(B1_QUALITY_POLICY.finality_safety_lag_ms) ||
      !Number.isFinite(B1_FINALITY_SAFETY_LAG_MS) ||
      typeof renderKvRows !== 'function' || typeof DateCtor !== 'function') {
    throw new TypeError('STAGE_B_MTF_CONTROLLER_DEPS');
  }

  const button = document.getElementById('stageBMtfBtn');
  const status = document.getElementById('stageBMtfStatus');
  const list = document.getElementById('stageBMtfResult');
  if (!button || !status || !list || typeof list.replaceChildren !== 'function') {
    throw new TypeError('STAGE_B_MTF_CONTROLLER_ELEMENTS');
  }

  let activeController = null;
  let generation = 0;

  function reset() {
    generation++;
    if (activeController) activeController.abort();
    activeController = null;
    button.disabled = false;
    status.textContent = 'Диагностика по запросу · ' + state.symbol;
    list.replaceChildren();
  }

  async function run() {
    reset();
    const runGeneration = generation;
    const symbol = state.symbol;
    const controller = new AbortControllerCtor();
    activeController = controller;
    button.disabled = true;
    status.textContent = 'Измерение времени Bybit · ' + symbol;
    const current = () => runGeneration === generation &&
      symbol === state.symbol && !controller.signal.aborted;

    try {
      const report = await StageBMtfProbe.run({
        symbol,
        signal: controller.signal,
        fetchMtf: (nextSymbol, signal, options) => B1MtfEngine.fetchAndAssemble(
          selectedMarketAdapter, nextSymbol, signal, options
        ),
        analyzeStructure: (entry, timeframe, asOf) => {
          const snapshot = entry.snapshot;
          const quality_report = entry.quality_report;
          const a = B2CausalSwingEngine.analyze({
            snapshot, quality_report, timeframe,
            analysis_as_of_ms: asOf, policy: B2_POLICY_A
          });
          const b = B2BSwingSequenceEngine.analyze({
            b2a_result: a, policy: B2_POLICY_B
          });
          return B2CSwingStructureEngine.analyze({
            snapshot, quality_report, b2a_result: a, b2b_result: b,
            timeframe, analysis_as_of_ms: asOf, policy: B2_POLICY_C
          });
        },
        analyzeConfluence: (mtf, b2c_by_timeframe, spread) =>
          B2FMtfStructureConfluenceEngine.analyze({
            mtf_result: mtf,
            b2c_by_timeframe,
            policy: {
              version: 'b2f-live-probe-v1',
              b1_mtf_contract_version: '1.0.0',
              b1_contract_version: B1DataContract.VERSION,
              b1_validator_version: B1QualityValidator.VERSION,
              b1_quality_policy_version: B1_QUALITY_POLICY.version,
              b2b_engine_version: B2_POLICY_C.b2b_engine_version,
              b2b_policy_version: B2_POLICY_C.b2b_policy_version,
              b2b_same_candle_dual_pivot_policy: B2_POLICY_C.b2b_same_candle_dual_pivot_policy,
              b2c_engine_version: '2.1.0-b2c',
              b2c_policy_version: B2_POLICY_C.version,
              finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
              max_provider_time_spread_ms: spread
            }
          }),
        progress: (n, total) => {
          if (current()) status.textContent = 'Проверено ' + n + '/' + total + ' · ' + symbol;
        }
      });

      if (!current()) return null;
      status.textContent = symbol + ' · допустимых B2-F: ' + report.valid + '/' +
        report.samples.length + ' · ' + new DateCtor().toLocaleString('ru-RU');
      const rows = [{
        k: 'Рассинхронизация',
        v: report.maxObservedSpreadMs === null
          ? 'Не измерена'
          : report.maxObservedSpreadMs + ' мс (максимум из ' + report.measured + ')'
      }];
      for (let i = 0; i < report.samples.length; i++) {
        const sample = report.samples[i];
        const description = sample.states
          ? ['1d', '4h', '1h'].map(tf => tf.toUpperCase() + ': ' + sample.states[tf]).join(' · ') +
            ' · ' + sample.alignment
          : (sample.b2fReasons || sample.reasons || []).join(', ') || sample.status;
        rows.push({
          k: 'Замер ' + (i + 1),
          v: (sample.spread === null ? '—' : sample.spread + ' мс') + ' · ' + description
        });
      }
      rows.push({ k: 'Полномочия', v: 'DIAGNOSTIC_ONLY · порог не калиброван' });
      renderKvRows(list, rows);
      return report;
    } catch (error) {
      if (current()) status.textContent = 'Диагностика не завершена: ' +
        (error && error.message ? error.message : String(error));
      return null;
    } finally {
      if (runGeneration === generation) {
        button.disabled = false;
        activeController = null;
      }
    }
  }

  return Object.freeze({
    reset,
    run,
    isRunning: () => activeController !== null
  });
}

module.exports = { createStageBMtfController };
