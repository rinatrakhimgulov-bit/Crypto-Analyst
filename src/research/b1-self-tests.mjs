import { BybitAdapter } from '../data/bybit-rest-adapter.mjs';
import { B1DataContract } from '../data/b1-data-contract.mjs';
import { B1QualityValidator, B1_QUALITY_POLICY } from '../data/b1-quality-validator.mjs';
import { B1MtfEngine } from '../data/b1-mtf-engine.mjs';
function installB1SelfTests(window){
    window.B1MtfSelfTest = {
      async runAll() {
        const results = [];
        const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, error: error.message }); } };
        const asyncTests = [];
        const expect = (condition, message) => { if (!condition) throw new Error(message); };
        const step = { '1d': 86400000, '4h': 14400000, '1h': 3600000 };
        // Anchor fixtures to the current UTC day so provider-time future checks stay deterministic across years.
        const baseBoundary = Math.floor(Date.now() / step['1d']) * step['1d'];
        const cutoff = Math.floor(baseBoundary / step['1h']) * step['1h'] + step['1h'] - 100;
        const spread = 200, count = 120, now = cutoff + 5000;
        const make = (tf, providerTime, opts = {}) => {
          const rawLimit = count + Math.ceil(spread / step[tf]) + 2;
          const latestOpen = Math.floor(providerTime / step[tf]) * step[tf];
          const rows = Array.from({ length: rawLimit }, (_, i) => {
            const ts = latestOpen - i * step[tf];
            const close = 1000 + i * 0.1;
            return [String(ts), String(close), String(close + 2), String(close - 2), String(close + 1), '10', '10000'];
          });
          const dataset = BybitAdapter.normalize(rows, {
            symbol: opts.symbol || 'BTCUSDT', interval: INTERVAL_FOR_TEST[tf],
            hostUsed: 'api.bybit.com', serverTimeMs: providerTime,
            providerServerTimeMs: opts.localFallback ? null : providerTime,
            timeSource: opts.localFallback ? 'local_fallback' : 'provider',
            clockSkewMs: 0, requestedCount: rawLimit,
            tickerStatus: { available: false, price: null, timeMs: null, hostUsed: 'api.bybit.com', error: 'MTF fixture' }
          });
          dataset.fetchedAtLocalMs = opts.stale ? now - 121000 : now - 1000;
          return dataset;
        };
        const INTERVAL_FOR_TEST = { '1d': 'D', '4h': '240', '1h': '60' };
        const set = (extra = {}) => ({
          '1d': make('1d', cutoff, extra['1d'] || {}),
          '4h': make('4h', cutoff + 100, extra['4h'] || {}),
          '1h': make('1h', cutoff + 200, extra['1h'] || {})
        });
        const run = (datasets = set(), opts = { maxProviderTimeSpreadMs: spread, closedCandleCount: count }) =>
          B1MtfEngine.assemble(datasets, now, opts);

        test('01 valid 1D/4H/1H set shares minimum provider cutoff', () => {
          const result = run();
          expect(result.directional_allowed && result.status === 'VALID', 'valid synchronized set was blocked: ' + JSON.stringify(result.reasons));
          expect(result.analysis_as_of_ms === cutoff && result.provider_time_spread_ms === spread, 'common cutoff or spread is wrong');
          expect(step && result.required_timeframes.join(',') === '1d,4h,1h', 'required timeframe order is wrong');
        });
        test('02 later 1H candle after cutoff is excluded and counted', () => {
          const result = run();
          expect(result.timeframes['1h'].excluded_after_cutoff_count === 1, 'post-cutoff candle was not excluded');
          expect(result.timeframes['1h'].analysis_candles.length === count, '1H closed coverage was shortened');
          expect(result.timeframes['1h'].forming_context && result.timeframes['1h'].forming_context.open_time_ms <= cutoff, 'forming context is not anchored to cutoff');
        });
        test('03 missing timeframe fails closed', () => {
          const data = set(); delete data['4h'];
          const result = run(data);
          expect(!result.directional_allowed && result.reasons.some(r => r.code === 'MTF_TIMEFRAME_MISSING'), 'missing timeframe was accepted');
        });
        test('04 provider time fallback cannot qualify', () => {
          const result = run(set({ '4h': { localFallback: true } }));
          expect(!result.directional_allowed && result.reasons.some(r => r.code === 'MTF_PROVIDER_TIME_UNTRUSTED'), 'local time fallback was accepted');
        });
        test('05 provider time spread beyond policy fails closed', () => {
          const changed = set();
          changed['1h'].providerServerTimeMs = cutoff + 1000;
          const blocked = run(changed);
          expect(!blocked.directional_allowed && blocked.reasons.some(r => r.code === 'MTF_PROVIDER_TIME_SPREAD_EXCEEDED'), 'excessive spread was accepted');
        });
        test('06 stale timeframe blocks aggregate', () => {
          const result = run(set({ '4h': { stale: true } }));
          expect(!result.directional_allowed && result.status === 'STALE', 'stale timeframe did not block aggregate');
        });
        test('07 wrong symbol blocks aggregate', () => {
          const result = run(set({ '1h': { symbol: 'ETHUSDT' } }));
          expect(!result.directional_allowed && result.reasons.some(r => r.code === 'MTF_SYMBOL_MISMATCH'), 'mixed symbols were accepted');
        });
        test('08 incomplete closed coverage blocks aggregate', () => {
          const data = set();
          data['1h'].allCandles = data['1h'].allCandles.slice(0, -5);
          data['1h'].quality.totalFetched -= 5;
          data['1h'].quality.requestedCount -= 5;
          data['1h'].quality.responseShortfall = 0;
          const result = run(data);
          expect(!result.directional_allowed && result.reasons.some(r => r.code === 'MTF_CLOSED_COVERAGE_INCOMPLETE'), 'short coverage was accepted');
        });
        test('09 exact finality boundary is accepted', () => {
          const exactCutoff = cutoff + 600;
          const data = {
            '1d': make('1d', exactCutoff),
            '4h': make('4h', exactCutoff),
            '1h': make('1h', exactCutoff)
          };
          const result = B1MtfEngine.assemble(data, exactCutoff + 1000, { maxProviderTimeSpreadMs: 0, closedCandleCount: count });
          expect(result.timeframes['1h'].analysis_candles.some(c => c.close_time_ms + B1_QUALITY_POLICY.finality_safety_lag_ms === exactCutoff), 'candle exactly at the 500 ms finality boundary was not admitted');
        });
        test('10 result and nested candles are deeply immutable', () => {
          const result = run();
          expect(Object.isFrozen(result) && Object.isFrozen(result.timeframes) &&
            Object.isFrozen(result.timeframes['1d'].snapshot) &&
            Object.isFrozen(result.timeframes['1d'].analysis_candles) &&
            Object.isFrozen(result.timeframes['1d'].analysis_candles[0]), 'MTF result is not deeply immutable');
        });
        test('11 forming and pending-finality candles never enter the closed-only analysis slice', () => {
          const result = run();
          for (const tf of B1MtfEngine.REQUIRED_TIMEFRAMES) {
            expect(result.timeframes[tf].analysis_candles.every(c =>
              c.closed_state === 'TIME_DERIVED' &&
              c.open_time_ms <= result.analysis_as_of_ms &&
              c.close_time_ms + B1_QUALITY_POLICY.finality_safety_lag_ms <= result.analysis_as_of_ms
            ), tf + ' analysis slice contains non-final candle data');
          }
        });
        test('12 provider-time spread one millisecond above policy fails closed', () => {
          const data = set();
          data['1h'].providerServerTimeMs = cutoff + spread + 1;
          const result = run(data);
          expect(!result.directional_allowed &&
            result.reasons.some(r => r.code === 'MTF_PROVIDER_TIME_SPREAD_EXCEEDED'),
            'spread above policy by one millisecond was accepted');
        });
        test('13 multiple post-cutoff rows fail closed', () => {
          const data = set();
          data['1h'].allCandles.push({
            ts: cutoff + step['1h'], closeTs: cutoff + 2 * step['1h'],
            open: 100, high: 102, low: 99, close: 101, volume: 10, turnover: 1010
          });
          const result = run(data);
          expect(!result.directional_allowed &&
            result.reasons.some(r => r.code === 'MTF_MULTIPLE_POST_CUTOFF_ROWS'),
            'multiple post-cutoff rows were accepted');
        });
        test('14 pending-finality candles remain context and are excluded from analysis', () => {
          const providerTime = cutoff + 200;
          const data = {
            '1d': make('1d', providerTime),
            '4h': make('4h', providerTime),
            '1h': make('1h', providerTime)
          };
          const result = run(data, { maxProviderTimeSpreadMs: 0, closedCandleCount: count });
          const pending = result.timeframes['1h'].pending_finality_context;
          expect(pending.length > 0 && pending.every(c => c.closed_state === 'UNKNOWN'),
            'pending-finality candle was not retained as explicit context');
          expect(result.timeframes['1h'].analysis_candles.every(c =>
            c.closed_state === 'TIME_DERIVED' &&
            c.close_time_ms + B1_QUALITY_POLICY.finality_safety_lag_ms <= result.analysis_as_of_ms
          ), 'pending-finality candle leaked into the analysis slice');
        });
        test('15 missing measured provider-time spread policy fails closed', () => {
          const result = B1MtfEngine.assemble(set(), now, { closedCandleCount: count });
          expect(result.status === 'INVALID' && !result.directional_allowed &&
            result.reasons.some(r => r.code === 'MTF_PROVIDER_TIME_POLICY_MISSING'),
            'missing spread policy did not fail closed');
        });
        asyncTests.push(['16 failed timeframe request aborts sibling fetches', async () => {
          const seen = [];
          const adapter = {
            fetchMarketSnapshot(_symbol, interval, signal) {
              seen.push({ interval, signal });
              if (interval === '240') return Promise.reject(new Error('synthetic timeframe failure'));
              return new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
              });
            }
          };
          let rejected = false;
          try {
            await B1MtfEngine.fetchAndAssemble(adapter, 'BTCUSDT', null, {
              maxProviderTimeSpreadMs: spread, closedCandleCount: count
            });
          } catch (_) { rejected = true; }
          expect(rejected && seen.length === 3 && seen.every(item => item.signal.aborted),
            'failed timeframe did not abort all sibling requests');
        }]);
        asyncTests.push(['17 missing closed-candle count is rejected before network requests', async () => {
          let fetchCalls = 0;
          const adapter = { fetchMarketSnapshot() { fetchCalls++; return Promise.resolve(null); } };
          let rejected = false;
          try {
            await B1MtfEngine.fetchAndAssemble(adapter, 'BTCUSDT', null, { maxProviderTimeSpreadMs: spread });
          } catch (error) { rejected = error instanceof RangeError; }
          expect(rejected && fetchCalls === 0, 'missing closedCandleCount silently defaulted or started requests');
        }]);
        asyncTests.push(['18 Bybit 1000-row cap rejects oversized history before network requests', async () => {
          let fetchCalls = 0;
          const adapter = { fetchMarketSnapshot() { fetchCalls++; return Promise.resolve(null); } };
          let rejected = false;
          try {
            await B1MtfEngine.fetchAndAssemble(adapter, 'BTCUSDT', null, {
              maxProviderTimeSpreadMs: 0, closedCandleCount: 999
            });
          } catch (error) { rejected = /1000-row maximum/.test(error.message); }
          expect(rejected && fetchCalls === 0, 'oversized MTF history was truncated or sent to the adapter');
        }]);
        asyncTests.push(['19 external AbortSignal cancels all three timeframe requests', async () => {
          const external = new AbortController();
          const seen = [];
          const adapter = {
            fetchMarketSnapshot(_symbol, interval, signal) {
              seen.push({ interval, signal });
              return new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
              });
            }
          };
          const pending = B1MtfEngine.fetchAndAssemble(adapter, 'BTCUSDT', external.signal, {
            maxProviderTimeSpreadMs: spread, closedCandleCount: count
          });
          await Promise.resolve();
          external.abort(new Error('synthetic external cancellation'));
          let rejected = false;
          try { await pending; } catch (_) { rejected = true; }
          expect(rejected && seen.length === 3 && seen.every(item => item.signal.aborted),
            'external cancellation did not reach all timeframe requests');
        }]);
        asyncTests.push(['20 superseded MTF generation cannot publish late results', async () => {
          let requestCount = 0;
          const adapter = {
            fetchMarketSnapshot(_symbol, interval, signal) {
              requestCount++;
              if (requestCount <= 3) {
                return new Promise((resolve, reject) => {
                  signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
                });
              }
              const tf = { D: '1d', '240': '4h', '60': '1h' }[interval];
              const providerTime = { '1d': cutoff, '4h': cutoff + 100, '1h': cutoff + 200 }[tf];
              const dataset = make(tf, providerTime);
              dataset.fetchedAtLocalMs = Date.now();
              return Promise.resolve(dataset);
            }
          };
          const coordinator = B1MtfEngine.createCoordinator();
          const options = { maxProviderTimeSpreadMs: spread, closedCandleCount: count };
          const first = coordinator.fetch(adapter, 'BTCUSDT', options);
          const second = coordinator.fetch(adapter, 'BTCUSDT', options);
          const latest = await second;
          const obsolete = await first;
          expect(latest.superseded === false && latest.result.directional_allowed,
            'latest generation did not publish a valid synchronized result');
          expect(obsolete.superseded === true, 'superseded generation published a result');
        }]);
        for (const [name, fn] of asyncTests) {
          try { await fn(); results.push({ name, passed: true }); }
          catch (error) { results.push({ name, passed: false, error: error.message }); }
        }
        return { results, totals: { total: results.length, passed: results.filter(x => x.passed).length, failed: results.filter(x => !x.passed).length } };
      }
    };

    window.B1DataContractSelfTest = {
      runAll() {
        const results = [];
        const assert = (name, condition, detail = '') => results.push({ name, passed: Boolean(condition), detail });
        const base = {
          symbol: 'BTCUSDT',
          interval: '60',
          hostUsed: 'api.bybit.com',
          timeSource: 'provider',
          providerServerTimeMs: 7200500,
          fetchedAtLocalMs: 7200200,
          allCandles: [
            { ts: 3600000, closeTs: 7200000, open: 100, high: 110, low: 90, close: 105, volume: 2, turnover: 210, rawIndex: 1 },
            { ts: 7200000, closeTs: 10800000, open: 105, high: 112, low: 101, close: 108, volume: 3, turnover: 324, rawIndex: 0 }
          ],
          closedCandles: [{ ts: 3600000, closeTs: 7200000, open: 100, high: 110, low: 90, close: 105, volume: 2, turnover: 210, rawIndex: 1 }],
          formingCandle: { ts: 7200000, closeTs: 10800000, open: 105, high: 112, low: 101, close: 108, volume: 3, turnover: 324, rawIndex: 0 },
          tickerStatus: { available: true, price: 109, timeMs: 7200200, hostUsed: 'api.bybit.com' },
          quality: { gaps: 0, duplicates: 0, invalidRows: 0, misalignedTimestamps: 0 }
        };
        const snapshot = B1DataContract.toSnapshot(base);
        const tf = snapshot.candles_by_timeframe['1h'][0];
        const forming = snapshot.forming_candle_by_timeframe['1h'];
        assert('canonical symbol maps BTCUSDT to BTC/USDT', snapshot.canonical_symbol === 'BTC/USDT');
        assert('market type is provider-neutral linear_perpetual', snapshot.market_type === 'linear_perpetual');
        assert('Bybit base volume is preserved', tf.volume_base === 2);
        assert('Bybit quote turnover is preserved separately', tf.volume_quote === 210);
        assert('closed REST candle is TIME_DERIVED, not CONFIRMED', tf.closed_state === 'TIME_DERIVED');
        assert('forming candle is separate and OPEN', forming && forming.closed_state === 'OPEN');
        assert('ticker quote is separate from OHLCV candles', snapshot.quote.available && snapshot.quote.price === 109 && !('price' in tf));
        assert('quality remains UNASSESSED until B1-B', snapshot.aggregate_quality.status === 'UNASSESSED');
        assert('source row index is preserved as provenance', tf.source_reference.raw_index === 1);
        assert('REST finality uses provider time and safety lag, not legacy closed array', tf.closed_state === 'TIME_DERIVED');
        const beforeLag = Object.assign({}, base, { providerServerTimeMs: 7200499 });
        const beforeLagSnapshot = B1DataContract.toSnapshot(beforeLag);
        assert('candle remains UNKNOWN immediately before safety-lag threshold', beforeLagSnapshot.unclassified_candles_by_timeframe['1h'].some(c => c.open_time_ms === 3600000));
        const atLag = Object.assign({}, base, { providerServerTimeMs: 7200500 });
        const atLagSnapshot = B1DataContract.toSnapshot(atLag);
        assert('candle becomes TIME_DERIVED exactly at safety-lag threshold', atLagSnapshot.candles_by_timeframe['1h'].some(c => c.open_time_ms === 3600000));
        const afterLag = Object.assign({}, base, { providerServerTimeMs: 7200501 });
        const afterLagSnapshot = B1DataContract.toSnapshot(afterLag);
        assert('candle remains TIME_DERIVED immediately after safety-lag threshold', afterLagSnapshot.candles_by_timeframe['1h'].some(c => c.open_time_ms === 3600000));

        const ethSnapshot = B1DataContract.toSnapshot(Object.assign({}, base, { symbol: 'ETHUSDT', interval: '240' }));
        assert('canonical symbol maps ETHUSDT to ETH/USDT', ethSnapshot.canonical_symbol === 'ETH/USDT');
        assert('Bybit 240 interval maps to 4h', Array.isArray(ethSnapshot.candles_by_timeframe['4h']));
        const dailySnapshot = B1DataContract.toSnapshot(Object.assign({}, base, { interval: 'D' }));
        assert('Bybit D interval maps to 1d', Array.isArray(dailySnapshot.candles_by_timeframe['1d']));
        const noTickerSnapshot = B1DataContract.toSnapshot(Object.assign({}, base, {
          tickerStatus: { available: false, price: null, timeMs: null, hostUsed: 'api.bybit.com', error: 'simulated unavailable' }
        }));
        assert('unavailable ticker is not converted into a quote price', noTickerSnapshot.quote.available === false && noTickerSnapshot.quote.price === null);

        const multipleForming = Object.assign({}, base, {
          allCandles: base.allCandles.concat([{ts:10800000,closeTs:14400000,open:108,high:112,low:107,close:110,volume:1,turnover:110,rawIndex:2}])
        });
        let multipleFormingRejected = false;
        try { B1DataContract.toSnapshot(multipleForming); } catch (err) { multipleFormingRejected = err instanceof RangeError; }
        assert('multiple forming candles for one timeframe are rejected rather than silently dropping all but one',multipleFormingRejected);
        const noProviderTime = Object.assign({}, base, { timeSource: 'local_fallback', providerServerTimeMs: null });
        const unknownSnapshot = B1DataContract.toSnapshot(noProviderTime);
        assert('local clock fallback cannot claim candle finality', unknownSnapshot.candles_by_timeframe['1h'].length === 0);
        assert('candles without provider time are kept unclassified', unknownSnapshot.unclassified_candles_by_timeframe['1h'].length === 2);
        assert('missing provider time is explicit in metadata', unknownSnapshot.provider_metadata.time_source === 'local_fallback');

        const normalizeMeta = {
          symbol: 'BTCUSDT', interval: '60', hostUsed: 'selftest', requestedCount: 200,
          serverTimeMs: 10801000, providerServerTimeMs: 10801000,
          timeSource: 'provider', clockSkewMs: 0,
          tickerStatus: { available: false, price: null, timeMs: null, hostUsed: 'selftest' }
        };
        const row = (ts, open, high, low, close, volume, turnover) =>
          [String(ts), String(open), String(high), String(low), String(close), String(volume), String(turnover)];
        assert('provider time parser accepts positive safe integer milliseconds',BybitAdapter.parseProviderTime(10800000)===10800000&&BybitAdapter.parseProviderTime('10800000')===10800000);
        assert('provider time parser rejects booleans, decimals, zero, and unsafe integers',BybitAdapter.parseProviderTime(true)===null&&BybitAdapter.parseProviderTime('1.5')===null&&BybitAdapter.parseProviderTime(0)===null&&BybitAdapter.parseProviderTime(Number.MAX_SAFE_INTEGER+1)===null);
        const localClockOnly=BybitAdapter.normalize([
          row(7200000,100,110,90,105,2,210),
          row(3600000,99,105,95,100,1,100)
        ],{...normalizeMeta,serverTimeMs:10801000,providerServerTimeMs:null,timeSource:'local_fallback'});
        assert('local wall clock cannot place any REST candle into legacy closedCandles used by analytics',
          localClockOnly.closedCandles.length===0 &&
          localClockOnly.quality.closedCount===0 &&
          localClockOnly.formingCandle!==null);
        const malformedRawRows = BybitAdapter.normalize([null, {}, ['3600000', '100', '110', '90', '105', '2']], normalizeMeta);
        assert('null, object, and truncated raw kline rows are counted without aborting normalization',
          malformedRawRows.quality.invalidRows === 3 &&
          malformedRawRows.quality.invalidTimestamps === 3 &&
          malformedRawRows.allCandles.length === 0);
        const extendedRawRow=BybitAdapter.normalize([row(3600000,100,110,90,105,2,210).concat('unexpected')],normalizeMeta);
        assert('raw kline rows with unexpected extra fields fail closed instead of silently ignoring schema drift',extendedRawRow.quality.invalidRows===1&&extendedRawRow.allCandles.length===0);
        const malformedNumericRows = BybitAdapter.normalize([
          ['7200000', true, '110', '90', '105', '2', '210'],
          ['3600000', '0x64', '110', '90', '105', '2', '210']
        ], normalizeMeta);
        assert('raw OHLCV fields must be decimal numeric strings, not booleans or coercible hex values',
          malformedNumericRows.quality.invalidRows === 2 && malformedNumericRows.allCandles.length === 0);
        const negativeTurnoverRows = BybitAdapter.normalize([
          ['7200000', '100', '110', '90', '105', '2', '-1']
        ], normalizeMeta);
        assert('negative quote turnover is rejected instead of silently erased',
          negativeTurnoverRows.quality.invalidRows === 1 && negativeTurnoverRows.allCandles.length === 0);

        const identicalDup = BybitAdapter.normalize([
          row(7200000, 100, 110, 90, 105, 2, 210),
          row(3600000, 99, 105, 95, 100, 1, 100),
          row(3600000, 99, 105, 95, 100, 1, 100)
        ], normalizeMeta);
        assert('identical raw duplicate is counted and deterministically collapsed', identicalDup.quality.duplicates === 1 && identicalDup.quality.identicalDuplicateCount === 1 && identicalDup.quality.conflictingDuplicateCount === 0 && identicalDup.allCandles.length === 2);
        assert('adapter preserves requested limit separately from raw rows received', identicalDup.quality.requestedCount === 200 && identicalDup.quality.totalFetched === 3 && identicalDup.quality.responseShortfall === 197);
        const conflictingDup = BybitAdapter.normalize([
          row(7200000, 100, 110, 90, 105, 2, 210),
          row(3600000, 99, 105, 95, 100, 1, 100),
          row(3600000, 99, 106, 95, 100, 1, 100)
        ], normalizeMeta);
        assert('conflicting duplicate timestamp is quarantined, not silently selected', conflictingDup.quality.conflictingDuplicateCount === 1 && conflictingDup.quality.conflictingDuplicateTimestamps[0] === 3600000 && !conflictingDup.allCandles.some(c => c.ts === 3600000));
        const rawOrder = BybitAdapter.normalize([
          row(7200000, 100, 110, 90, 105, 2, 210),
          row(3600000, 99, 105, 95, 100, 1, 100),
          row(5400000, 100, 106, 96, 102, 1, 102)
        ], normalizeMeta);
        assert('Bybit newest-first raw ordering anomaly is retained before sorting', rawOrder.quality.rawOutOfOrderCount === 1 && rawOrder.quality.rawOrderExpected === 'descending' && rawOrder.allCandles[0].ts === 3600000);

        const totals = { total: results.length, passed: results.filter(x => x.passed).length, failed: results.filter(x => !x.passed).length };
        return { results, totals };
      }
    };

    window.B1QualityValidatorSelfTest = {
      runAll() {
        const results=[];
        const assert=(name,condition,detail='')=>results.push({name,passed:Boolean(condition),detail});
        const step=3600000, lag=500, baseOpen=3600000, baseClose=7200000, now=7201000;
        const candle=(openTime,closeTime,state='TIME_DERIVED',overrides={})=>({
          provider_id:'bybit-v5-rest',venue:'bybit',market_type:'linear_perpetual',
          canonical_symbol:'BTC/USDT',provider_symbol:'BTCUSDT',timeframe:'1h',
          open_time_ms:openTime,close_time_ms:closeTime,
          open:100,high:110,low:90,close:105,volume_base:2,volume_quote:210,
          closed_state:state,provider_event_time_ms:now,received_at_ms:now-100,
          source_reference:{endpoint:'/v5/market/kline',host:'api.bybit.com',raw_index:0},
          normalizer_version:'bybit-rest-v1',...overrides
        });
        const policy={
          version:'test-policy-1',finality_safety_lag_ms:lag,future_tolerance_ms:1000,
          max_transport_age_ms:5000,
          max_market_series_lag_ms_by_timeframe:{'1h':0,'4h':0,'1d':0},
          minimum_required_count_by_timeframe:{'1h':1,'4h':1,'1d':1},
          allow_identical_duplicates:true
        };
        const makeSnapshot=(opts={})=>{
          const providerTime=opts.providerTime===undefined?now:opts.providerTime;
          const receivedAt=opts.receivedAt===undefined?now-100:opts.receivedAt;
          const state=opts.state||'TIME_DERIVED';
          const c=candle(baseOpen,baseClose,state,{provider_event_time_ms:providerTime,received_at_ms:receivedAt,...(opts.candleOverrides||{})});
          const stampEvidence=list=>list.map(x=>x&&typeof x==='object'?({...x,provider_event_time_ms:providerTime,received_at_ms:receivedAt}):x);
          return {
            contract_version:B1DataContract.VERSION,snapshot_id:'selftest',canonical_symbol:'BTC/USDT',
            market_type:'linear_perpetual',analysis_as_of_ms:providerTime,
            provider_metadata:{provider_id:'bybit-v5-rest',venue:'bybit',provider_symbol:'BTCUSDT',host:'api.bybit.com',time_source:opts.timeSource||'provider'},
            provider_server_time_ms:providerTime,received_at_ms:receivedAt,
            candles_by_timeframe:{'1h':opts.closed===undefined?[c]:stampEvidence(opts.closed)},
            forming_candle_by_timeframe:{'1h':opts.forming===undefined?null:stampEvidence([opts.forming])[0]},
            unclassified_candles_by_timeframe:{'1h':stampEvidence(opts.unknown||[])},
            quality_by_timeframe:{'1h':{status:'UNASSESSED'}},aggregate_quality:{status:'UNASSESSED',reasons:[]},
            source_diagnostics:{requested_count:1,response_shortfall:0,raw_row_count:1,invalid_row_count:0,duplicate_count:0,identical_duplicate_count:0,conflicting_duplicate_count:0,conflicting_duplicate_timestamps:[],raw_out_of_order_count:0,raw_order_expected:'descending',excluded_after_cutoff_count:0}
          };
        };
        const run=(snap,pol=policy,at=now)=>B1QualityValidator.validate(snap,pol,at).report;
        const valid=run(makeSnapshot());
        assert('complete fresh snapshot passes VALID',valid.status==='VALID'&&valid.valid_count===1);
        const wrongContractVersion=makeSnapshot();
        wrongContractVersion.contract_version='1.0.0';
        assert('unsupported canonical contract version fails closed',run(wrongContractVersion).status==='INVALID'&&run(wrongContractVersion).reasons.some(r=>r.code==='SNAPSHOT_SCHEMA_INVALID'));
        const missingSnapshotId=makeSnapshot();
        missingSnapshotId.snapshot_id='';
        assert('canonical snapshot without stable snapshot id fails closed',run(missingSnapshotId).status==='INVALID'&&run(missingSnapshotId).reasons.some(r=>r.code==='SNAPSHOT_SCHEMA_INVALID'));
        assert('requested count and raw response count remain distinct',valid.requested_count===1&&valid.raw_received_count===1&&valid.expected_count===1&&valid.response_shortfall===0);
        const missingProviderId=makeSnapshot();
        delete missingProviderId.provider_metadata.provider_id;
        assert('provider metadata without provider_id is rejected before candle checks',run(missingProviderId).status==='INVALID'&&run(missingProviderId).reasons.some(r=>r.code==='PROVIDER_METADATA_INVALID'));
        const arrayProviderMetadata=makeSnapshot();
        arrayProviderMetadata.provider_metadata=[];
        assert('array is not accepted as provider metadata object',run(arrayProviderMetadata).status==='INVALID'&&run(arrayProviderMetadata).reasons.some(r=>r.code==='PROVIDER_METADATA_INVALID'));
        const missingClosedMapKey=makeSnapshot();
        delete missingClosedMapKey.candles_by_timeframe['1h'];
        assert('all canonical timeframe maps must explicitly contain the selected key',run(missingClosedMapKey).status==='INVALID'&&run(missingClosedMapKey).reasons.some(r=>r.code==='CANDLE_COLLECTION_KEY_MISSING'));
        const nullClosedCollection=makeSnapshot();
        nullClosedCollection.candles_by_timeframe['1h']=null;
        assert('null closed collection is malformed, not an empty history',run(nullClosedCollection).status==='INVALID'&&run(nullClosedCollection).reasons.some(r=>r.code==='CANDLE_COLLECTION_INVALID'));
        const arrayFormingCollection=makeSnapshot();
        arrayFormingCollection.forming_candle_by_timeframe['1h']=[];
        assert('forming collection cannot be represented by an array',run(arrayFormingCollection).status==='INVALID'&&run(arrayFormingCollection).reasons.some(r=>r.code==='CANDLE_COLLECTION_INVALID'));
        const missingTime=makeSnapshot({providerTime:null,timeSource:'local_fallback',state:'UNKNOWN',closed:[],unknown:[candle(baseOpen,baseClose,'UNKNOWN')]});
        assert('local fallback time cannot pass finality validation',run(missingTime).status==='INVALID');
        const shortResponse=makeSnapshot();
        shortResponse.source_diagnostics.requested_count=200;
        shortResponse.source_diagnostics.response_shortfall=199;
        const shortReport=run(shortResponse);
        assert('short provider response is reported without fabricating missing candle gaps',shortReport.status==='DEGRADED'&&shortReport.response_shortfall===199&&shortReport.missing_count===0);
        const stale=makeSnapshot({receivedAt:now-6000});
        assert('transport age above policy threshold is STALE',run(stale).status==='STALE'&&run(stale).reasons.some(r=>r.code==='TRANSPORT_STALE'));
        const zeroReceiveTime=makeSnapshot({receivedAt:0});
        assert('zero receive timestamp is invalid provenance, not a valid transport age',run(zeroReceiveTime).status==='INVALID'&&run(zeroReceiveTime).reasons.some(r=>r.code==='RECEIVE_TIME_INVALID'));
        const negativeReceiveTime=makeSnapshot({receivedAt:-1});
        assert('negative receive timestamp is rejected',run(negativeReceiveTime).status==='INVALID'&&run(negativeReceiveTime).reasons.some(r=>r.code==='RECEIVE_TIME_INVALID'));
        const exactTransportBoundary=makeSnapshot({receivedAt:now-policy.max_transport_age_ms});
        assert('transport age exactly at policy threshold remains acceptable',run(exactTransportBoundary).status==='VALID');
        const overTransportBoundary=makeSnapshot({receivedAt:now-policy.max_transport_age_ms-1});
        assert('transport age one millisecond above threshold becomes STALE',run(overTransportBoundary).status==='STALE');
        const badOhlc=makeSnapshot({candleOverrides:{high:80}});
        assert('impossible OHLC relationship is rejected',run(badOhlc).status==='INVALID'&&run(badOhlc).invalid_ohlc_count===1);
        const negativeVolume=makeSnapshot({candleOverrides:{volume_base:-0.1}});
        assert('negative base volume is rejected',run(negativeVolume).status==='INVALID'&&run(negativeVolume).negative_volume_count===1);
        assert('closed candle with negative volume is excluded from valid history',run(negativeVolume).valid_count===0);
        const zeroVolume=makeSnapshot({candleOverrides:{volume_base:0,volume_quote:0}});
        assert('zero volumes are valid numeric observations',run(zeroVolume).status==='VALID');
        const gapCandle=candle(4*step,5*step,'TIME_DERIVED');
        const gapNow=5*step+lag;
        const gapSnap=makeSnapshot({providerTime:gapNow,receivedAt:gapNow-100,closed:[candle(step,2*step,'TIME_DERIVED'),gapCandle]});
        gapSnap.source_diagnostics.requested_count=2;
        gapSnap.source_diagnostics.raw_row_count=2;
        const gapReport=run(gapSnap,policy,gapNow);
        assert('internal missing candle is reported as DEGRADED',gapReport.status==='DEGRADED'&&gapReport.missing_count===2);
        const insufficient=makeSnapshot({closed:[]});
        insufficient.source_diagnostics.requested_count=1;
        insufficient.source_diagnostics.raw_row_count=0;
        insufficient.source_diagnostics.response_shortfall=1;
        const insufficientPolicy={...policy,max_market_series_lag_ms_by_timeframe:{...policy.max_market_series_lag_ms_by_timeframe,'1h':2*step}};
        const insufficientReport=run(insufficient,insufficientPolicy);
        assert('missing required history has distinct INSUFFICIENT status',insufficientReport.status==='INSUFFICIENT'&&insufficientReport.insufficient_history===true);
        const noClosedDefaultReport=run(insufficient);
        assert('empty closed series is INSUFFICIENT, not falsely classified as market-stale',noClosedDefaultReport.status==='INSUFFICIENT'&&noClosedDefaultReport.market_series_lag_ms===null);
        const finalityMismatch=makeSnapshot({state:'OPEN'});
        assert('closed collection with OPEN finality state is rejected',run(finalityMismatch).status==='INVALID');
        const unknownBeforeThreshold=makeSnapshot({providerTime:baseClose+lag-1,closed:[],unknown:[candle(baseOpen,baseClose,'UNKNOWN')]});
        const finalityBoundaryPolicy={...policy,max_market_series_lag_ms_by_timeframe:{...policy.max_market_series_lag_ms_by_timeframe,'1h':step}};
        const beforeThresholdReport=run(unknownBeforeThreshold,finalityBoundaryPolicy,baseClose+lag-1);
        assert('UNKNOWN is accepted only in the unclassified collection immediately before finality threshold',beforeThresholdReport.status==='INSUFFICIENT'&&beforeThresholdReport.unknown_finality_count===1&&!beforeThresholdReport.reasons.some(r=>r.code==='CANDLE_FINALITY_MISMATCH'));
        const atThreshold=makeSnapshot({providerTime:baseClose+lag,state:'TIME_DERIVED'});
        const atThresholdReport=run(atThreshold,policy,baseClose+lag);
        assert('TIME_DERIVED closed candle is accepted exactly at finality threshold',atThresholdReport.status==='VALID'&&atThresholdReport.closed_count===1);
        const formingOnly=makeSnapshot({providerTime:baseOpen+1000,closed:[],forming:candle(baseOpen,baseClose,'OPEN')});
        const formingOnlyPolicy={...policy,max_market_series_lag_ms_by_timeframe:{...policy.max_market_series_lag_ms_by_timeframe,'1h':step}};
        assert('forming candle cannot satisfy minimum closed-history requirement',run(formingOnly,formingOnlyPolicy).status==='INSUFFICIENT'&&run(formingOnly,formingOnlyPolicy).valid_count===0);
        const wrongSymbol=makeSnapshot({candleOverrides:{canonical_symbol:'ETH/USDT'}});
        assert('candle from a different symbol is rejected',run(wrongSymbol).status==='INVALID'&&run(wrongSymbol).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongProviderSymbol=makeSnapshot({candleOverrides:{provider_symbol:'ETHUSDT'}});
        assert('candle provider symbol must match snapshot provider metadata',run(wrongProviderSymbol).status==='INVALID'&&run(wrongProviderSymbol).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongVenue=makeSnapshot({candleOverrides:{venue:'other-exchange'}});
        assert('candle venue must match snapshot provider metadata',run(wrongVenue).status==='INVALID'&&run(wrongVenue).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongNormalizer=makeSnapshot({candleOverrides:{normalizer_version:'unrecognized-normalizer'}});
        assert('candle normalizer version must match the canonical contract',run(wrongNormalizer).status==='INVALID'&&run(wrongNormalizer).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongSourceHost=makeSnapshot({candleOverrides:{source_reference:{endpoint:'/v5/market/kline',host:'api.bytick.com',raw_index:0}}});
        assert('candle source host must match snapshot provider host',run(wrongSourceHost).status==='INVALID'&&run(wrongSourceHost).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongMetadataSymbol=makeSnapshot();
        wrongMetadataSymbol.provider_metadata.provider_symbol='ETHUSDT';
        assert('snapshot canonical symbol must agree with provider symbol metadata',run(wrongMetadataSymbol).status==='INVALID'&&run(wrongMetadataSymbol).reasons.some(r=>r.code==='PROVIDER_METADATA_INVALID'));
        const wrongTimeframe=makeSnapshot({candleOverrides:{timeframe:'4h'}});
        assert('candle timeframe must match snapshot timeframe',run(wrongTimeframe).status==='INVALID'&&run(wrongTimeframe).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongReceiveTime=makeSnapshot({candleOverrides:{received_at_ms:now-99}});
        assert('candle receive time must match snapshot receive time',run(wrongReceiveTime).status==='INVALID'&&run(wrongReceiveTime).reasons.some(r=>r.code==='CANDLE_PROVENANCE_MISMATCH'));
        const wrongAnalysisTime=makeSnapshot();
        wrongAnalysisTime.analysis_as_of_ms=now-1;
        assert('analysis as-of time must match provider server time',run(wrongAnalysisTime).status==='INVALID'&&run(wrongAnalysisTime).reasons.some(r=>r.code==='ANALYSIS_TIME_PROVENANCE_MISMATCH'));
        const providerTimeAtFutureTolerance=makeSnapshot({providerTime:now+policy.future_tolerance_ms});
        assert('provider time exactly at future tolerance remains acceptable',run(providerTimeAtFutureTolerance).status==='VALID');
        const providerTimeBeyondFutureTolerance=makeSnapshot({providerTime:now+policy.future_tolerance_ms+1});
        assert('provider time one millisecond beyond future tolerance is rejected',run(providerTimeBeyondFutureTolerance).status==='INVALID'&&run(providerTimeBeyondFutureTolerance).reasons.some(r=>r.code==='PROVIDER_TIME_IN_FUTURE'));
        const dailyStep=86400000, dayOpen=10*dailyStep, dayClose=11*dailyStep;
        const dailyNow=dayClose+3600000;
        const dailyClosed=candle(dayOpen,dayClose,'TIME_DERIVED',{timeframe:'1d',provider_event_time_ms:dailyNow,received_at_ms:dailyNow-100});
        const dailyForming=candle(dayClose,dayClose+dailyStep,'OPEN',{timeframe:'1d',provider_event_time_ms:dailyNow,received_at_ms:dailyNow-100});
        const dailySnapshot={
          contract_version:B1DataContract.VERSION,snapshot_id:'daily-selftest',canonical_symbol:'BTC/USDT',market_type:'linear_perpetual',
          analysis_as_of_ms:dailyNow,provider_metadata:{provider_id:'bybit-v5-rest',venue:'bybit',provider_symbol:'BTCUSDT',host:'api.bybit.com',time_source:'provider'},provider_server_time_ms:dailyNow,received_at_ms:dailyNow-100,
          candles_by_timeframe:{'1d':[dailyClosed]},forming_candle_by_timeframe:{'1d':dailyForming},
          unclassified_candles_by_timeframe:{'1d':[]},
          source_diagnostics:{requested_count:2,response_shortfall:0,raw_row_count:2,invalid_row_count:0,duplicate_count:0,identical_duplicate_count:0,conflicting_duplicate_count:0,conflicting_duplicate_timestamps:[],raw_out_of_order_count:0,raw_order_expected:'descending',excluded_after_cutoff_count:0}
        };
        const dailyPolicy={...policy,minimum_required_count_by_timeframe:{...policy.minimum_required_count_by_timeframe,'1d':1}};
        const dailyReport=B1QualityValidator.validate(dailySnapshot,dailyPolicy,dailyNow).report;
        assert('forming daily candle does not make previous closed daily candle stale',dailyReport.status==='VALID'&&dailyReport.market_series_lag_ms===0);
        const staleMarketSnapshot=makeSnapshot({providerTime:now+2*step,receivedAt:now-100});
        const staleMarketReport=run(staleMarketSnapshot,policy,now+2*step);
        assert('market-series lag above policy threshold has distinct STALE status',staleMarketReport.status==='STALE'&&staleMarketReport.reasons.some(r=>r.code==='MARKET_SERIES_STALE'));
        const marketLagBoundary=makeSnapshot({providerTime:now+step,receivedAt:now+step-100});
        const marketBoundaryPolicy={...policy,max_market_series_lag_ms_by_timeframe:{...policy.max_market_series_lag_ms_by_timeframe,'1h':step}};
        const marketBoundaryReport=run(marketLagBoundary,marketBoundaryPolicy,now+step);
        assert('market-series lag exactly at policy threshold remains acceptable',marketBoundaryReport.status==='VALID'&&marketBoundaryReport.market_series_lag_ms===step);
        const misaligned=makeSnapshot({candleOverrides:{open_time_ms:baseOpen+1000,close_time_ms:baseClose+1000}});
        assert('non-UTC-grid candle timestamp is rejected',run(misaligned).status==='INVALID'&&run(misaligned).misaligned_timestamp_count===1);
        const future=makeSnapshot({candleOverrides:{open_time_ms:now+2000,close_time_ms:now+step+2000}});
        assert('candle beyond provider future tolerance is rejected',run(future).status==='INVALID'&&run(future).future_timestamp_count===1);
        const duplicateCanonical=makeSnapshot({closed:[candle(baseOpen,baseClose),candle(baseOpen,baseClose)]});
        assert('duplicate canonical timestamp is rejected',run(duplicateCanonical).status==='INVALID'&&run(duplicateCanonical).reasons.some(r=>r.code==='CANONICAL_DUPLICATE_TIMESTAMP'));
        const irregularGap=makeSnapshot({providerTime:14000000,closed:[
          candle(baseOpen,baseClose),
          candle(8100000,11700000)
        ]});
        irregularGap.source_diagnostics.requested_count=2;
        irregularGap.source_diagnostics.raw_row_count=2;
        assert('non-integral candle interval delta is INVALID, not a zero-sized gap',
          run(irregularGap).status==='INVALID' &&
          run(irregularGap).reasons.some(r=>r.code==='IRREGULAR_CANDLE_INTERVAL') &&
          run(irregularGap).missing_count===0);
        const malformedEntry=makeSnapshot({closed:[null]});
        const malformedEntryReport=run(malformedEntry);
        assert('null candle entries fail closed without crashing gap analysis',malformedEntryReport.status==='INVALID'&&malformedEntryReport.reasons.some(r=>r.code==='CANDLE_ENTRY_INVALID'));
        const nonFiniteVolume=makeSnapshot({candleOverrides:{volume_base:NaN}});
        assert('non-finite volume is rejected',run(nonFiniteVolume).status==='INVALID'&&run(nonFiniteVolume).non_finite_count===1);
        assert('closed candle with non-finite volume is excluded from valid history',run(nonFiniteVolume).valid_count===0);
        const infiniteVolume=makeSnapshot({candleOverrides:{volume_quote:Infinity}});
        assert('infinite quote volume is rejected',run(infiniteVolume).status==='INVALID'&&run(infiniteVolume).non_finite_count===1);
        const stringVolume=makeSnapshot({candleOverrides:{volume_base:'2'}});
        assert('string volume is rejected rather than silently coerced',run(stringVolume).status==='INVALID'&&run(stringVolume).non_finite_count===1);
        const oversizedResponse=makeSnapshot();
        oversizedResponse.source_diagnostics.requested_count=1;
        oversizedResponse.source_diagnostics.raw_row_count=2;
        oversizedResponse.source_diagnostics.response_shortfall=0;
        assert('raw response exceeding requested count is rejected',run(oversizedResponse).status==='INVALID'&&run(oversizedResponse).reasons.some(r=>r.code==='RAW_RESPONSE_EXCEEDS_REQUEST'));
        const inconsistentShortfall=makeSnapshot();
        inconsistentShortfall.source_diagnostics.requested_count=200;
        inconsistentShortfall.source_diagnostics.raw_row_count=1;
        inconsistentShortfall.source_diagnostics.response_shortfall=198;
        assert('inconsistent requested/raw/shortfall diagnostics fail closed',run(inconsistentShortfall).status==='INVALID'&&run(inconsistentShortfall).reasons.some(r=>r.code==='RAW_COUNT_PROVENANCE_INCONSISTENT'));
        const normalizedAccounting=makeSnapshot();
        normalizedAccounting.source_diagnostics.requested_count=2;
        normalizedAccounting.source_diagnostics.raw_row_count=2;
        assert('raw/invalid/duplicate/conflict counts must reconcile with normalized candle collections',
          run(normalizedAccounting).status==='INVALID' &&
          run(normalizedAccounting).reasons.some(r=>r.code==='NORMALIZED_ROW_ACCOUNTING_MISMATCH'));
        const wrongRawOrderContract=makeSnapshot();
        wrongRawOrderContract.source_diagnostics.raw_order_expected='ascending';
        assert('raw order direction expectation is mandatory and must match the Bybit adapter contract',run(wrongRawOrderContract).status==='INVALID'&&run(wrongRawOrderContract).reasons.some(r=>r.code==='RAW_DIAGNOSTICS_MISSING'));
        const missingConflictEvidence=makeSnapshot();
        missingConflictEvidence.source_diagnostics.conflicting_duplicate_timestamps=null;
        assert('conflicting duplicate timestamp evidence is mandatory even when no conflicts are reported',
          run(missingConflictEvidence).status==='INVALID' &&
          run(missingConflictEvidence).reasons.some(r=>r.code==='RAW_DIAGNOSTICS_MISSING'));
        const missingConflictTimestamp=makeSnapshot();
        missingConflictTimestamp.source_diagnostics.duplicate_count=1;
        missingConflictTimestamp.source_diagnostics.conflicting_duplicate_count=1;
        assert('conflicting duplicate rows require timestamp-level quarantine evidence',
          run(missingConflictTimestamp).status==='INVALID' &&
          run(missingConflictTimestamp).reasons.some(r=>r.code==='CONFLICTING_DUPLICATE_TIMESTAMPS_MISSING'));
        const negativeRawCount=makeSnapshot();
        negativeRawCount.source_diagnostics.raw_row_count=-1;
        assert('negative raw row count is rejected as missing critical provenance',run(negativeRawCount).status==='INVALID'&&run(negativeRawCount).reasons.some(r=>r.code==='RAW_DIAGNOSTICS_MISSING'));
        const invalidRowsExceedRaw=makeSnapshot();
        invalidRowsExceedRaw.source_diagnostics.invalid_row_count=2;
        assert('invalid raw row count cannot exceed total raw rows',run(invalidRowsExceedRaw).status==='INVALID'&&run(invalidRowsExceedRaw).reasons.some(r=>r.code==='INVALID_ROW_COUNT_EXCEEDS_RAW'));
        const duplicateBreakdownMismatch=makeSnapshot();
        duplicateBreakdownMismatch.source_diagnostics.duplicate_count=2;
        duplicateBreakdownMismatch.source_diagnostics.identical_duplicate_count=1;
        assert('duplicate count must equal identical plus conflicting duplicate rows',run(duplicateBreakdownMismatch).status==='INVALID'&&run(duplicateBreakdownMismatch).reasons.some(r=>r.code==='DUPLICATE_COUNT_PROVENANCE_INCONSISTENT'));
        const duplicateBreakdownValid=makeSnapshot();
        duplicateBreakdownValid.source_diagnostics.duplicate_count=2;
        duplicateBreakdownValid.source_diagnostics.identical_duplicate_count=2;
        duplicateBreakdownValid.source_diagnostics.raw_row_count=3;
        duplicateBreakdownValid.source_diagnostics.requested_count=3;
        assert('consistent identical duplicate row counts remain DEGRADED when permitted',run(duplicateBreakdownValid).status==='DEGRADED');
        const duplicateRejectPolicy={...policy,allow_identical_duplicates:false};
        const duplicateRejectReport=run(duplicateBreakdownValid,duplicateRejectPolicy);
        assert('identical duplicates are rejected when policy disallows them',duplicateRejectReport.status==='INVALID'&&duplicateRejectReport.reasons.some(r=>r.code==='IDENTICAL_DUPLICATES_NOT_ALLOWED'));
        const openInClosed=makeSnapshot({providerTime:baseOpen+1000,closed:[candle(baseOpen,baseClose,'OPEN')]});
        assert('OPEN candle cannot be stored in closed collection',run(openInClosed).status==='INVALID'&&run(openInClosed).reasons.some(r=>r.code==='CANDLE_COLLECTION_STATE_MISMATCH'));
        const closedInForming=makeSnapshot({closed:[],forming:candle(baseOpen,baseClose,'TIME_DERIVED')});
        assert('TIME_DERIVED candle cannot be stored in forming collection',run(closedInForming).status==='INVALID'&&run(closedInForming).reasons.some(r=>r.code==='CANDLE_COLLECTION_STATE_MISMATCH'));
        const unknownInClosed=makeSnapshot({closed:[candle(baseOpen,baseClose,'UNKNOWN')],providerTime:baseClose+100});
        assert('UNKNOWN candle cannot be stored in closed collection during safety lag',run(unknownInClosed).status==='INVALID'&&run(unknownInClosed).reasons.some(r=>r.code==='CANDLE_COLLECTION_STATE_MISMATCH'));
        const quoteExtreme=makeSnapshot();
        quoteExtreme.quote={available:true,price:1e99,provider_event_time_ms:now,received_at_ms:now-100};
        assert('quote price is isolated from candle quality validation',run(quoteExtreme).status==='VALID');
        const fourHourStep=4*step,fourHourOpen=4*fourHourStep,fourHourClose=fourHourOpen+fourHourStep;
        const fourHourNow=fourHourClose+lag;
        const fourHourCandle=candle(fourHourOpen,fourHourClose,'TIME_DERIVED',{timeframe:'4h',provider_event_time_ms:fourHourNow,received_at_ms:fourHourNow-100});
        const fourHourSnapshot={
          contract_version:B1DataContract.VERSION,snapshot_id:'4h-selftest',canonical_symbol:'BTC/USDT',market_type:'linear_perpetual',
          analysis_as_of_ms:fourHourNow,provider_metadata:{provider_id:'bybit-v5-rest',venue:'bybit',provider_symbol:'BTCUSDT',host:'api.bybit.com',time_source:'provider'},provider_server_time_ms:fourHourNow,received_at_ms:fourHourNow-100,
          candles_by_timeframe:{'4h':[fourHourCandle]},forming_candle_by_timeframe:{'4h':null},
          unclassified_candles_by_timeframe:{'4h':[]},
          source_diagnostics:{requested_count:1,response_shortfall:0,raw_row_count:1,invalid_row_count:0,duplicate_count:0,identical_duplicate_count:0,conflicting_duplicate_count:0,conflicting_duplicate_timestamps:[],raw_out_of_order_count:0,raw_order_expected:'descending',excluded_after_cutoff_count:0}
        };
        const fourHourReport=B1QualityValidator.validate(fourHourSnapshot,policy,fourHourNow).report;
        assert('4h aligned closed candle passes the same quality contract',fourHourReport.status==='VALID'&&fourHourReport.valid_count===1);
        assert('1d aligned closed candle passes quality contract',dailyReport.status==='VALID'&&dailyReport.closed_count===1&&dailyReport.forming_count===1);
        const deterministicA=run(makeSnapshot()),deterministicB=run(makeSnapshot());
        assert('same input and explicit time produce deterministic report',JSON.stringify(deterministicA)===JSON.stringify(deterministicB));
        const immutableSnapshot=makeSnapshot();
        const immutableBefore=JSON.stringify(immutableSnapshot);
        run(immutableSnapshot);
        assert('validator does not mutate canonical snapshot',JSON.stringify(immutableSnapshot)===immutableBefore);
        const emptyPolicyVersion=run(makeSnapshot(),{...policy,version:'   '},now);
        assert('policy version must be a non-empty identifier',emptyPolicyVersion.status==='INVALID'&&emptyPolicyVersion.reasons.some(r=>r.code==='POLICY_INVALID'));
        const invalidPolicy=run(makeSnapshot(),{version:'broken'},now);
        assert('incomplete policy fails closed',invalidPolicy.status==='INVALID'&&invalidPolicy.reasons.some(r=>r.code==='POLICY_INVALID'));
        const integrationNow=10800500;
        const integrationRows=[
          ['7200000','100','110','90','105','2','210'],
          ['3600000','99','105','95','100','1','100']
        ];
        const integrationDataset=BybitAdapter.normalize(integrationRows,{
          symbol:'BTCUSDT',interval:'60',requestedCount:2,hostUsed:'selftest',serverTimeMs:integrationNow,
          providerServerTimeMs:integrationNow,timeSource:'provider',clockSkewMs:0,
          tickerStatus:{available:false,price:null,timeMs:null,hostUsed:'selftest'}
        });
        integrationDataset.fetchedAtLocalMs=integrationNow-100;
        const integrationSnapshot=B1DataContract.toSnapshot(integrationDataset);
        const integrationPolicy={...policy,minimum_required_count_by_timeframe:{...policy.minimum_required_count_by_timeframe,'1h':2}};
        const integrationReport=B1QualityValidator.validate(integrationSnapshot,integrationPolicy,integrationNow).report;
        assert('Bybit normalizer → canonical snapshot → quality validator integration passes',integrationReport.status==='VALID'&&integrationReport.valid_count===2);
        const totals={total:results.length,passed:results.filter(x=>x.passed).length,failed:results.filter(x=>!x.passed).length};
        return {results,totals};
      }
    };

    // =========================================================================

}

export { installB1SelfTests };
