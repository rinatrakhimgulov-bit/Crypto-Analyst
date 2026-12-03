import { B1_FINALITY_SAFETY_LAG_MS } from './bybit-rest-adapter.mjs';
    // 1.1. B1 CANONICAL DATA CONTRACT (B1-A; mapping only, no decision gate yet)
    // =========================================================================
    const B1DataContract = (() => {
      const VERSION = '1.1.0';
      const NORMALIZER_VERSION = 'bybit-rest-v1';
      const TIMEFRAME_MAP = { '5': '5m', '15': '15m', '60': '1h', '240': '4h', D: '1d' };

      function canonicalSymbol(providerSymbol) {
        const value = String(providerSymbol || '').toUpperCase();
        const swap = value.match(/^([A-Z0-9]+)-USDT-SWAP$/);
        if (swap) return swap[1] + '/USDT';
        const match = value.match(/^([A-Z0-9]+)(USDT|USDC)$/);
        return match ? `${match[1]}/${match[2]}` : value;
      }

      function unassessedQuality(dataset, timeframe) {
        const q = dataset.quality || {};
        return {
          status: 'UNASSESSED',
          reasons: [{
            code: 'VALIDATION_NOT_RUN',
            severity: 'INFO',
            timeframe,
            message: 'B1 quality validator has not run yet.'
          }],
          expected_count: null,
          received_count: Number.isFinite(q.totalFetched) ? q.totalFetched : (Array.isArray(dataset.allCandles) ? dataset.allCandles.length : 0),
          valid_count: null,
          missing_count: Number.isFinite(q.gaps) ? q.gaps : null,
          duplicate_count: Number.isFinite(q.duplicates) ? q.duplicates : null,
          out_of_order_count: null,
          invalid_ohlc_count: null,
          non_finite_count: null,
          negative_volume_count: null,
          misaligned_timestamp_count: Number.isFinite(q.misalignedTimestamps) ? q.misalignedTimestamps : null,
          future_timestamp_count: null,
          stale_age_ms: null,
          insufficient_history: null
        };
      }

      function providerSpec(meta) {
        const isOkx = meta && (meta.provider_id === 'okx-v5-rest' || meta.venue === 'okx');
        if (isOkx) return meta.provider_id === 'okx-v5-rest' && meta.venue === 'okx' &&
          /^[A-Z0-9]+-USDT-SWAP$/.test(meta.provider_symbol) && meta.host === 'www.okx.com'
          ? {normalizer:'okx-rest-v1',endpoint:'/api/v5/market/candles',explicit:true} : null;
        return {normalizer:NORMALIZER_VERSION,endpoint:'/v5/market/kline',explicit:false};
      }

      // Isolated mapping. Do not select OKX in the running app until its transport, cache and journal are scoped.
      function fromOkxSnapshot(raw) {
        const interval = Object.keys(TIMEFRAME_MAP).find(k => TIMEFRAME_MAP[k] === raw?.timeframe);
        const symbol = raw?.canonical_symbol?.replace('/','');
        if (!interval || !raw || raw.provider_id !== 'okx-v5-rest' || raw.venue !== 'okx' ||
            raw.market_type !== 'linear_perpetual' || raw.normalizer_version !== 'okx-rest-v1' ||
            typeof symbol !== 'string' || raw.provider_symbol !== symbol.slice(0,-4)+'-USDT-SWAP' ||
            canonicalSymbol(raw.provider_symbol) !== raw.canonical_symbol ||
            raw.analysis_as_of_ms !== raw.provider_server_time_ms ||
            !Number.isSafeInteger(raw.closed_cutoff_ms) || raw.closed_cutoff_ms > raw.analysis_as_of_ms ||
            !Array.isArray(raw.closed) || raw.closed.some(c=>c.confirmed!==true) ||
            (raw.forming && raw.forming.confirmed!==false)) throw Error('OKX_DATASET_SCOPE_OR_FINALITY');
        const all = [...raw.closed,...(raw.forming?[raw.forming]:[])];
        if (raw.raw_row_count !== all.length || raw.requested_count !== raw.raw_row_count) throw Error('OKX_UNACCOUNTED_ROWS');
        const provider = {provider_id:raw.provider_id,venue:raw.venue,provider_symbol:raw.provider_symbol,host:'www.okx.com',time_source:'provider'};
        return {symbol,interval,source:'OKX',marketType:'Linear Perpetual',hostUsed:provider.host,provider,
          fetchedAtLocalMs:raw.received_at_ms,serverTimeMs:raw.provider_server_time_ms,providerServerTimeMs:raw.provider_server_time_ms,timeSource:'provider',
          allCandles:all,closedCandles:raw.closed,formingCandle:raw.forming,
          tickerStatus:{available:true,price:raw.ticker.price,timeMs:raw.ticker.provider_event_time_ms,hostUsed:provider.host},
          quality:{requestedCount:raw.requested_count,totalFetched:raw.raw_row_count,responseShortfall:0,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending',gaps:0}};
      }

      function toCanonicalCandle(candle, dataset, timeframe) {
        const provider = dataset.provider || {provider_id:'bybit-v5-rest',venue:'bybit',provider_symbol:dataset.symbol,host:dataset.hostUsed};
        const spec = providerSpec(provider);
        if (!spec) throw Error('PROVIDER_SPEC_INVALID');
        let closedState = 'UNKNOWN';
        const providerTime = dataset.providerServerTimeMs;
        const closeBoundary = candle.closeTs;
        if (
          dataset.timeSource === 'provider' &&
          Number.isSafeInteger(providerTime) &&
          Number.isSafeInteger(closeBoundary) &&
          closeBoundary > candle.ts
        ) {
          if (providerTime < closeBoundary) closedState = 'OPEN';
          else if (providerTime >= closeBoundary + B1_FINALITY_SAFETY_LAG_MS) closedState = spec.explicit ? (candle.confirmed === true ? 'CONFIRMED' : 'UNKNOWN') : 'TIME_DERIVED';
        }
        return {
          provider_id: provider.provider_id,
          venue: provider.venue,
          market_type: 'linear_perpetual',
          canonical_symbol: canonicalSymbol(dataset.symbol),
          provider_symbol: provider.provider_symbol,
          timeframe,
          open_time_ms: candle.ts,
          close_time_ms: candle.closeTs,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume_base: candle.volume,
          volume_quote: Number.isFinite(candle.turnover) ? candle.turnover : null,
          trade_count: null,
          taker_buy_volume_base: null,
          closed_state: closedState,
          provider_event_time_ms: Number.isFinite(dataset.providerServerTimeMs) ? dataset.providerServerTimeMs : null,
          received_at_ms: dataset.fetchedAtLocalMs,
          source_reference: {
            endpoint: spec.endpoint,
            ...(spec.explicit ? {provider_confirmed:candle.confirmed} : {}),
            host: dataset.hostUsed,
            raw_index: Number.isInteger(candle.rawIndex) ? candle.rawIndex : null
          },
          normalizer_version: spec.normalizer
        };
      }

      function toSnapshot(dataset) {
        if (!dataset || !Array.isArray(dataset.allCandles) || !Array.isArray(dataset.closedCandles)) {
          throw new TypeError('B1DataContract.toSnapshot: invalid legacy dataset');
        }
        const timeframe = TIMEFRAME_MAP[dataset.interval];
        if (!timeframe) throw new RangeError(`Unsupported Bybit interval: ${dataset.interval}`);

        const provider = dataset.provider || {provider_id:'bybit-v5-rest',venue:'bybit',provider_symbol:dataset.symbol,host:dataset.hostUsed,time_source:dataset.timeSource||'unknown'};
        if (!providerSpec(provider)) throw Error('PROVIDER_SPEC_INVALID');
        if (timeframe === '5m' && provider.provider_id !== 'okx-v5-rest') throw Error('5M_OKX_ONLY');
        const all = dataset.allCandles.map(c => toCanonicalCandle(c, dataset, timeframe));
        const closed = all.filter(c => c.closed_state === 'CONFIRMED' || c.closed_state === 'TIME_DERIVED');
        const openCandles = all.filter(c => c.closed_state === 'OPEN');
        if (openCandles.length > 1) {
          throw new RangeError('B1DataContract.toSnapshot: more than one forming candle for a single timeframe.');
        }
        const forming = openCandles[0] || null;
        const unclassified = all.filter(c => c.closed_state === 'UNKNOWN');
        const q = unassessedQuality(dataset, timeframe);
        const ticker = dataset.tickerStatus || {};
        const quoteAvailable = Boolean(ticker.available && Number.isFinite(ticker.price) && ticker.price > 0);

        return {
          contract_version: VERSION,
          snapshot_id: `${provider.provider_id}:${dataset.symbol}:${timeframe}:${dataset.fetchedAtLocalMs}`,
          canonical_symbol: canonicalSymbol(dataset.symbol),
          market_type: 'linear_perpetual',
          analysis_as_of_ms: Number.isFinite(dataset.providerServerTimeMs) ? dataset.providerServerTimeMs : null,
          provider_metadata: {...provider},
          provider_server_time_ms: Number.isFinite(dataset.providerServerTimeMs) ? dataset.providerServerTimeMs : null,
          received_at_ms: dataset.fetchedAtLocalMs,
          candles_by_timeframe: { [timeframe]: closed },
          forming_candle_by_timeframe: { [timeframe]: forming },
          unclassified_candles_by_timeframe: { [timeframe]: unclassified },
          quality_by_timeframe: { [timeframe]: q },
          aggregate_quality: {
            status: 'UNASSESSED',
            reasons: q.reasons.slice()
          },
          source_diagnostics: {
            requested_count: Number.isSafeInteger(dataset.quality && dataset.quality.requestedCount) ? dataset.quality.requestedCount : null,
            response_shortfall: Number.isSafeInteger(dataset.quality && dataset.quality.responseShortfall) ? dataset.quality.responseShortfall : null,
            raw_row_count: Number.isFinite(dataset.quality && dataset.quality.totalFetched) ? dataset.quality.totalFetched : null,
            invalid_row_count: Number.isFinite(dataset.quality && dataset.quality.invalidRows) ? dataset.quality.invalidRows : null,
            duplicate_count: Number.isFinite(dataset.quality && dataset.quality.duplicates) ? dataset.quality.duplicates : null,
            identical_duplicate_count: Number.isFinite(dataset.quality && dataset.quality.identicalDuplicateCount) ? dataset.quality.identicalDuplicateCount : null,
            conflicting_duplicate_count: Number.isFinite(dataset.quality && dataset.quality.conflictingDuplicateCount) ? dataset.quality.conflictingDuplicateCount : null,
            conflicting_duplicate_timestamps: Array.isArray(dataset.quality && dataset.quality.conflictingDuplicateTimestamps) ? dataset.quality.conflictingDuplicateTimestamps.slice() : null,
            raw_out_of_order_count: Number.isFinite(dataset.quality && dataset.quality.rawOutOfOrderCount) ? dataset.quality.rawOutOfOrderCount : null,
            raw_order_expected: dataset.quality && dataset.quality.rawOrderExpected ? dataset.quality.rawOrderExpected : null,
            excluded_after_cutoff_count: Number.isSafeInteger(dataset.mtfExcludedAfterCutoffCount) && dataset.mtfExcludedAfterCutoffCount >= 0 ? dataset.mtfExcludedAfterCutoffCount : 0
          },
          quote: {
            available: quoteAvailable,
            provider_id: quoteAvailable ? provider.provider_id : null,
            provider_symbol: provider.provider_symbol,
            market_type: 'linear_perpetual',
            price: quoteAvailable ? ticker.price : null,
            provider_event_time_ms: Number.isFinite(ticker.timeMs) ? ticker.timeMs : null,
            received_at_ms: dataset.fetchedAtLocalMs,
            host: ticker.hostUsed || dataset.hostUsed,
            error: quoteAvailable ? null : (ticker.error || 'Ticker unavailable')
          }
        };
      }

      return { VERSION, NORMALIZER_VERSION, canonicalSymbol, providerSpec, fromOkxSnapshot, toSnapshot };
    })();

    // =========================================================================

export { B1DataContract };
