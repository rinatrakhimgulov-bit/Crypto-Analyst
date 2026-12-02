'use strict';
const assert = require('node:assert/strict');
const { createMarketDataRuntime } = require('../src/app/data/market-data-runtime.cjs');

(async () => {
  const bybitCalls = [];
  const bybitAdapter = {
    source: 'Bybit',
    async fetchMarketSnapshot(...args) { bybitCalls.push(args); return { provider: 'Bybit' }; }
  };
  const raw = { marker: 'raw-okx-snapshot' };
  const closed = { close: 101, ts: 1000, closeTs: 2000 };
  const forming = { close: 102, ts: 2000, closeTs: 3000 };
  const dataset = {
    closedCandles: [closed],
    formingCandle: forming,
    providerServerTimeMs: 1500,
    fetchedAtLocalMs: 1400,
    tickerStatus: { price: 102.5, timeMs: 1450 },
    quality: {}
  };
  const okxCalls = [];
  const okxRestAdapter = {
    async fetchSnapshot(symbol, interval, options) {
      okxCalls.push({ symbol, interval, options });
      return raw;
    }
  };
  const b1Contract = {
    fromOkxSnapshot(value) {
      assert.strictEqual(value, raw);
      return dataset;
    }
  };
  const fakeWindow = search => ({ location: { search } });

  const bybitRuntime = createMarketDataRuntime({
    window: fakeWindow('?venue=bybit'),
    BybitAdapter: bybitAdapter,
    OkxRestAdapter: okxRestAdapter,
    B1DataContract: b1Contract,
    URLSearchParams
  });
  assert.equal(bybitRuntime.isOkxPreview, false);
  assert.strictEqual(bybitRuntime.selectedMarketAdapter, bybitAdapter);
  assert.equal(bybitRuntime.makeKey('BTCUSDT', '240'), 'BTCUSDT:240');
  assert.equal((await bybitRuntime.selectedMarketAdapter.fetchMarketSnapshot('ETHUSDT', '60')).provider, 'Bybit');
  assert.equal(bybitCalls.length, 1);

  const defaultRuntime = createMarketDataRuntime({
    window: fakeWindow(''),
    BybitAdapter: bybitAdapter,
    OkxRestAdapter: okxRestAdapter,
    B1DataContract: b1Contract,
    URLSearchParams
  });
  assert.equal(defaultRuntime.isOkxPreview, true, 'OKX is the default venue');
  assert.equal(defaultRuntime.selectedMarketAdapter.source, 'OKX');
  assert.equal(defaultRuntime.selectedMarketAdapter.marketType, 'Linear Perpetual');
  assert.equal(defaultRuntime.makeKey('BTCUSDT', '240'), 'okx:BTCUSDT:240');
  assert.equal(defaultRuntime.makeKey('ETHUSDT', '60'), 'okx:ETHUSDT:60');

  const explicitOkxRuntime = createMarketDataRuntime({
    window: fakeWindow('?venue=okx&source=preview'),
    BybitAdapter: bybitAdapter,
    OkxRestAdapter: okxRestAdapter,
    B1DataContract: b1Contract,
    URLSearchParams
  });
  assert.equal(explicitOkxRuntime.isOkxPreview, true);
  assert.equal(explicitOkxRuntime.selectedMarketAdapter.source, 'OKX');

  const signal = { abort: true };
  const result = await defaultRuntime.selectedMarketAdapter.fetchMarketSnapshot('BTCUSDT', '240', signal, 250);
  assert.deepEqual(okxCalls, [{ symbol: 'BTCUSDT', interval: '240', options: { limit: 250, signal } }]);
  assert.strictEqual(result, dataset);
  assert.equal(result.clockSkewMs, 100);
  assert.deepEqual(result.prices, {
    lastClosedPrice: 101,
    formingClosePrice: 102,
    tickerLastPrice: 102.5,
    tickerTimeMs: 1450,
    currentMarketPrice: 102.5,
    currentPriceSource: 'OKX REST ticker',
    priceWarning: null
  });
  assert.deepEqual(result.quality, {
    closedCount: 1,
    hasForming: true,
    invalidTimestamps: 0,
    anomalousIntervals: 0,
    misalignedTimestamps: 0,
    lastClosedOpenTs: 1000,
    lastClosedCloseTs: 2000,
    formingOpenTs: 2000,
    formingCloseTs: 3000
  });

  assert.throws(() => createMarketDataRuntime(), /window location/);
  assert.throws(() => createMarketDataRuntime({
    window: fakeWindow(''), BybitAdapter: {}, OkxRestAdapter: okxRestAdapter,
    B1DataContract: b1Contract, URLSearchParams
  }), /Bybit market adapter/);
  console.log('PASS market-data runtime: OKX default, explicit Bybit fallback, provider mapping, key namespace and dependency guards');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
