import { B1DataContract } from './b1-data-contract.mjs';
import { B1QualityValidator, B1_QUALITY_POLICY } from './b1-quality-validator.mjs';
    const B1MtfEngine = (() => {
      const REQUIRED = Object.freeze(['1d', '4h', '1h']);
      const FOUR = Object.freeze([...REQUIRED, '15m']);
      const INTERVAL = Object.freeze({ '1d': 'D', '4h': '240', '1h': '60', '15m': '15' });
      const STEP = Object.freeze({ '1d': 86400000, '4h': 14400000, '1h': 3600000, '15m': 900000 });
      const FINALITY = B1_QUALITY_POLICY.finality_safety_lag_ms;

      function freezeDeep(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
        Object.freeze(value);
        for (const key of Object.keys(value)) freezeDeep(value[key]);
        return value;
      }

      function failureFor(REQUIRED, code, message, details = {}) {
        const reason = { code, severity: 'CRITICAL', timeframe: null, message, ...details };
        return freezeDeep({
          contract_version: '1.0.0',
          status: 'INVALID',
          directional_allowed: false,
          analysis_as_of_ms: null,
          provider_time_spread_ms: null,
          timeframes: Object.fromEntries(REQUIRED.map(tf => [tf, {
            timeframe: tf, status: 'INVALID', snapshot: null, analysis_candles: [],
            quality_report: null, reasons: [{ ...reason, timeframe: tf }]
          }])),
          reasons: [reason]
        });
      }

      function assemble(datasetsByTimeframe, validationNowMs, options = {}) {
        const REQUIRED = options.include15m === true ? FOUR : B1MtfRequired();
        const failure = (code, message, details) => failureFor(REQUIRED, code, message, details);
        const maxSpread = options.maxProviderTimeSpreadMs;
        const closedCount = options.closedCandleCount;
        if (!Number.isSafeInteger(validationNowMs) || validationNowMs < 0)
          return failure('MTF_VALIDATION_TIME_INVALID', 'validationNowMs must be a non-negative safe integer.');
        if (!Number.isSafeInteger(maxSpread) || maxSpread < 0)
          return failure('MTF_PROVIDER_TIME_POLICY_MISSING', 'A measured non-negative maxProviderTimeSpreadMs is required.');
        if (!Number.isSafeInteger(closedCount) || closedCount < 1)
          return failure('MTF_CLOSED_COUNT_INVALID', 'closedCandleCount must be a positive safe integer.');
        if (REQUIRED.some(tf => closedCount < B1_QUALITY_POLICY.minimum_required_count_by_timeframe[tf]))
          return failure('MTF_CLOSED_COUNT_BELOW_POLICY', 'closedCandleCount must satisfy the current minimum history policy for every timeframe.');

        if (!datasetsByTimeframe || typeof datasetsByTimeframe !== 'object' || Array.isArray(datasetsByTimeframe))
          return failure('MTF_INPUT_MISSING', 'No timeframe datasets were supplied.');
        const missing = REQUIRED.filter(tf => !datasetsByTimeframe[tf]);
        if (missing.length) return failure('MTF_TIMEFRAME_MISSING', 'Required timeframe response is missing.', { timeframes: missing });

        const datasets = REQUIRED.map(tf => datasetsByTimeframe[tf]);
        const symbols = new Set(datasets.map(d => String(d && d.symbol || '')));
        const sources = new Set(datasets.map(d => String(d && d.source || '')));
        const markets = new Set(datasets.map(d => String(d && d.marketType || '')));
        if (symbols.size !== 1 || symbols.has('')) return failure('MTF_SYMBOL_MISMATCH', 'All timeframes must refer to one known instrument.');
        if (sources.size !== 1 || sources.has('')) return failure('MTF_PROVIDER_MISMATCH', 'All timeframes must use one known provider.');
        if (markets.size !== 1 || markets.has('')) return failure('MTF_MARKET_TYPE_MISMATCH', 'All timeframes must use one known market type.');

        const providerTimes = datasets.map(d => d && d.providerServerTimeMs);
        if (datasets.some(d => !d || d.timeSource !== 'provider' ||
            !Number.isSafeInteger(d.providerServerTimeMs) || d.providerServerTimeMs <= 0))
          return failure('MTF_PROVIDER_TIME_UNTRUSTED', 'Every timeframe requires a trusted provider server timestamp.');

        const cutoff = Math.min(...providerTimes);
        const spread = Math.max(...providerTimes) - cutoff;
        if (spread > maxSpread) {
          const failed = failure('MTF_PROVIDER_TIME_SPREAD_EXCEEDED', 'Provider-time spread exceeds the configured measured policy.', {
            provider_time_spread_ms: spread, max_provider_time_spread_ms: maxSpread
          });
          return freezeDeep({ ...failed, analysis_as_of_ms: cutoff, provider_time_spread_ms: spread });
        }

        const timeframes = {};
        const aggregateReasons = [];
        const statuses = [];

        for (const tf of REQUIRED) {
          const source = datasetsByTimeframe[tf];
          const step = STEP[tf];
          const localReasons = [];
          if (source.interval !== INTERVAL[tf]) {
            localReasons.push({ code: 'MTF_INTERVAL_MISMATCH', severity: 'CRITICAL', timeframe: tf, message: 'Dataset interval does not match the requested timeframe.' });
            timeframes[tf] = { timeframe: tf, status: 'INVALID', snapshot: null, analysis_candles: [], quality_report: null, reasons: localReasons };
            statuses.push('INVALID'); aggregateReasons.push(...localReasons); continue;
          }
          if (!Array.isArray(source.allCandles) || source.allCandles.length === 0) {
            localReasons.push({ code: 'MTF_NORMALIZED_CANDLES_MISSING', severity: 'CRITICAL', timeframe: tf, message: 'Normalized source candles are missing.' });
            timeframes[tf] = { timeframe: tf, status: 'INVALID', snapshot: null, analysis_candles: [], quality_report: null, reasons: localReasons };
            statuses.push('INVALID'); aggregateReasons.push(...localReasons); continue;
          }
          if (!Number.isSafeInteger(source.fetchedAtLocalMs) || source.fetchedAtLocalMs <= 0) {
            localReasons.push({ code: 'MTF_RECEIVE_TIME_INVALID', severity: 'CRITICAL', timeframe: tf, message: 'Local receive timestamp is missing or invalid.' });
            timeframes[tf] = { timeframe: tf, status: 'INVALID', snapshot: null, analysis_candles: [], quality_report: null, reasons: localReasons };
            statuses.push('INVALID'); aggregateReasons.push(...localReasons); continue;
          }

          const excluded = source.allCandles.filter(c => Number.isSafeInteger(c && c.ts) && c.ts > cutoff);
          if (excluded.length > 1) {
            localReasons.push({ code: 'MTF_MULTIPLE_POST_CUTOFF_ROWS', severity: 'CRITICAL', timeframe: tf, message: 'More than one normalized candle opens after the common cutoff.' });
          }
          const eligibleRows = source.allCandles.filter(c => Number.isSafeInteger(c && c.ts) && c.ts <= cutoff);
          const rebased = {
            ...source,
            serverTimeMs: cutoff,
            providerServerTimeMs: cutoff,
            timeSource: 'provider',
            allCandles: eligibleRows,
            closedCandles: [],
            formingCandle: null,
            mtfExcludedAfterCutoffCount: excluded.length
          };

          let snapshot, report;
          try {
            snapshot = B1DataContract.toSnapshot(rebased);
            report = B1QualityValidator.validate(snapshot, B1_QUALITY_POLICY, validationNowMs).report;
          } catch (error) {
            localReasons.push({ code: 'MTF_CANONICAL_MAPPING_FAILED', severity: 'CRITICAL', timeframe: tf, message: error && error.message ? error.message : 'Canonical mapping failed.' });
            timeframes[tf] = { timeframe: tf, status: 'INVALID', snapshot: null, analysis_candles: [], quality_report: null, reasons: localReasons };
            statuses.push('INVALID'); aggregateReasons.push(...localReasons); continue;
          }

          const closed = snapshot.candles_by_timeframe[tf] || [];
          const forming = snapshot.forming_candle_by_timeframe[tf] || null;
          const unknown = snapshot.unclassified_candles_by_timeframe[tf] || [];
          const expectedEnd = Math.floor((cutoff - FINALITY) / step) * step - step;
          const expectedStart = expectedEnd - (closedCount - 1) * step;
          const selected = closed.filter(c => c.open_time_ms >= expectedStart && c.open_time_ms <= expectedEnd);
          let coverageOk = selected.length === closedCount &&
            selected[0] && selected[0].open_time_ms === expectedStart &&
            selected[selected.length - 1] && selected[selected.length - 1].open_time_ms === expectedEnd;
          if (coverageOk) {
            for (let i = 0; i < selected.length; i++) {
              if (selected[i].open_time_ms !== expectedStart + i * step) { coverageOk = false; break; }
            }
          }
          if (!coverageOk) {
            localReasons.push({
              code: 'MTF_CLOSED_COVERAGE_INCOMPLETE', severity: 'CRITICAL', timeframe: tf,
              message: 'The exact requested closed-candle window is incomplete at the common cutoff.',
              expected_start_ms: expectedStart, expected_end_ms: expectedEnd,
              expected_count: closedCount, actual_count: selected.length
            });
          }
          if (excluded.length > 1 && !localReasons.some(r => r.code === 'MTF_MULTIPLE_POST_CUTOFF_ROWS')) {
            localReasons.push({ code: 'MTF_MULTIPLE_POST_CUTOFF_ROWS', severity: 'CRITICAL', timeframe: tf, message: 'Multiple post-cutoff rows are not accepted.' });
          }

          const status = localReasons.length ? 'INVALID' : report.status;
          const reasons = [
            ...report.reasons.map(r => ({ ...r, timeframe: tf })),
            ...localReasons
          ];
          const entry = {
            timeframe: tf,
            provider_time_ms: source.providerServerTimeMs,
            receive_time_ms: source.fetchedAtLocalMs,
            request_started_at_ms: Number.isSafeInteger(source.requestStartedAtMs) ? source.requestStartedAtMs : null,
            request_completed_at_ms: Number.isSafeInteger(source.requestCompletedAtMs) ? source.requestCompletedAtMs : null,
            excluded_after_cutoff_count: excluded.length,
            pending_finality_count: unknown.length,
            status,
            snapshot,
            analysis_candles: selected,
            forming_context: forming,
            pending_finality_context: unknown,
            quality_report: report,
            reasons
          };
          timeframes[tf] = entry;
          statuses.push(status);
          aggregateReasons.push(...reasons);
        }

        const precedence = ['INVALID', 'STALE', 'INSUFFICIENT', 'DEGRADED', 'VALID'];
        const aggregateStatus = precedence.find(status => statuses.includes(status)) || 'INVALID';
        const directionalAllowed = aggregateStatus === 'VALID' &&
          REQUIRED.every(tf => timeframes[tf] && timeframes[tf].status === 'VALID' &&
            timeframes[tf].quality_report &&
            timeframes[tf].quality_report.validator_version === B1QualityValidator.VERSION &&
            timeframes[tf].quality_report.policy_version === B1_QUALITY_POLICY.version &&
            timeframes[tf].quality_report.snapshot_id === timeframes[tf].snapshot.snapshot_id &&
            timeframes[tf].quality_report.status === 'VALID' &&
            timeframes[tf].analysis_candles.length === closedCount);

        return freezeDeep({
          contract_version: '1.0.0',
          symbol: datasets[0].symbol,
          source: datasets[0].source,
          market_type: datasets[0].marketType,
          required_timeframes: REQUIRED.slice(),
          analysis_as_of_ms: cutoff,
          provider_time_spread_ms: spread,
          max_provider_time_spread_ms: maxSpread,
          requested_closed_count: closedCount,
          status: aggregateStatus,
          directional_allowed: directionalAllowed,
          timeframes,
          reasons: aggregateReasons
        });
      }

      function B1MtfRequired() { return REQUIRED; }

      async function fetchAndAssemble(adapter, symbol, externalSignal, options = {}) {
        const REQUIRED = options.include15m === true ? FOUR : B1MtfRequired();
        const maxSpread = options.maxProviderTimeSpreadMs;
        const closedCount = options.closedCandleCount;
        if (!Number.isSafeInteger(maxSpread) || maxSpread < 0)
          throw new RangeError('A measured maxProviderTimeSpreadMs is required; no production default is assumed.');
        if (!Number.isSafeInteger(closedCount) || closedCount < 1)
          throw new RangeError('closedCandleCount must be a positive safe integer.');
        const controller = new AbortController();
        const onExternalAbort = () => controller.abort(externalSignal.reason || new Error('MTF request aborted'));
        if (externalSignal) {
          if (externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
          externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }
        try {
          const pairs = await Promise.all(REQUIRED.map(async tf => {
            const requestStartedAtMs = Date.now();
            const rawLimit = closedCount + Math.ceil(maxSpread / STEP[tf]) + 2;
            if (rawLimit > 1000) throw new RangeError('MTF raw request exceeds the Bybit V5 1000-row maximum.');
            const dataset = await adapter.fetchMarketSnapshot(symbol, INTERVAL[tf], controller.signal, rawLimit);
            dataset.requestStartedAtMs = requestStartedAtMs;
            dataset.requestCompletedAtMs = Date.now();
            return [tf, dataset];
          }).map(p => p.catch(error => { controller.abort(error); throw error; })));
          if (externalSignal && externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
          return assemble(Object.fromEntries(pairs), Date.now(), { ...options, closedCandleCount: closedCount });
        } finally {
          if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        }
      }

      function createCoordinator() {
        let generation = 0;
        let activeController = null;
        return Object.freeze({
          async fetch(adapter, symbol, options = {}) {
            const current = ++generation;
            if (activeController) activeController.abort(new Error('Superseded by newer MTF request.'));
            const controller = new AbortController();
            activeController = controller;
            try {
              const result = await fetchAndAssemble(adapter, symbol, controller.signal, options);
              if (current !== generation) return { superseded: true, generation: current };
              return { superseded: false, generation: current, result };
            } catch (error) {
              if (current !== generation) return { superseded: true, generation: current };
              throw error;
            } finally {
              if (current === generation && activeController === controller) activeController = null;
            }
          },
          cancel() {
            generation++;
            if (activeController) activeController.abort(new Error('MTF request cancelled.'));
            activeController = null;
          },
          get generation() { return generation; }
        });
      }

      return Object.freeze({ REQUIRED_TIMEFRAMES: REQUIRED, assemble, fetchAndAssemble, createCoordinator });
    })();


export { B1MtfEngine };
