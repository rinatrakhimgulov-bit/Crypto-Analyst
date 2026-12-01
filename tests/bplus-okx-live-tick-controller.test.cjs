'use strict';
const assert = require('node:assert/strict');
const { createOkxLiveTickController } = require('../src/app/runtime/okx-live-tick-controller.cjs');

function setup() {
  const events = [];
  const dataset = { source: 'OKX', qualityReport: { status: 'VALID' } };
  const state = {
    symbol: 'BTCUSDT',
    interval: '240',
    snapshotsByKey: new Map([['okx:BTCUSDT:240', { dataset }]]),
    lastConfirmedCandleKey: null,
    liveTicker: null
  };
  const chart = {
    candles: [{ ts: 1000 }],
    updateFormingCandleFromTicker(price) { events.push(['forming-candle', price]); return true; }
  };
  let fresh = null;
  const controller = createOkxLiveTickController({
    state,
    chart,
    makeKey: (symbol, interval) => 'okx:' + symbol + ':' + interval,
    intervalToMs: interval => interval === '240' ? 60000 : 0,
    freshLiveTicker: () => fresh,
    renderLivePrice: updateChart => events.push(['render-live-price', updateChart]),
    scheduleLiveRestReconciliation: (delay, reason) => events.push(['reconcile', delay, reason])
  });
  return { events, state, chart, controller, setFresh: value => { fresh = value; } };
}

{
  const { events, state, controller, setFresh } = setup();
  const wrongMarket = { symbol: 'ETHUSDT', interval: '240', lastPrice: 123, providerEventTimeMs: 2000 };
  controller.handleTick(wrongMarket);
  assert.equal(state.liveTicker, null);
  assert.deepEqual(events, []);

  const tick = { symbol: 'BTCUSDT', interval: '240', lastPrice: 101, providerEventTimeMs: 5000 };
  controller.handleTick(tick);
  assert.strictEqual(state.liveTicker, tick);
  assert.deepEqual(events, [], 'unfresh tick is stored but not rendered or applied');

  setFresh(tick);
  controller.handleTick(tick);
  assert.deepEqual(events, [['render-live-price', true], ['forming-candle', 101]]);
}

{
  const { events, state, controller, setFresh } = setup();
  const tick = { symbol: 'BTCUSDT', interval: '240', lastPrice: 102, providerEventTimeMs: 5000 };
  setFresh(tick);
  state.snapshotsByKey.set('okx:BTCUSDT:240', { dataset: { source: 'Bybit', qualityReport: { status: 'VALID' } } });
  controller.handleTick(tick);
  assert.strictEqual(state.liveTicker, tick);
  assert.deepEqual(events, [['render-live-price', true]], 'non-OKX or unadmitted data must not update the forming candle');
}

{
  const { events, controller, setFresh } = setup();
  const oldTick = { symbol: 'BTCUSDT', interval: '240', lastPrice: 103, providerEventTimeMs: 999 };
  setFresh(oldTick);
  controller.handleTick(oldTick);
  assert.deepEqual(events, [['render-live-price', true]], 'an event older than the forming candle is not applied');
}

{
  const { events, state, controller, setFresh } = setup();
  const boundaryTick = { symbol: 'BTCUSDT', interval: '240', lastPrice: 104, providerEventTimeMs: 61000 };
  setFresh(boundaryTick);
  controller.handleTick(boundaryTick);
  assert.equal(state.lastConfirmedCandleKey, 'okx:BTCUSDT:240:60000');
  assert.deepEqual(events, [['render-live-price', true], ['reconcile', 1000, 'OKX candle boundary']]);
  events.length = 0;
  controller.handleTick(boundaryTick);
  assert.deepEqual(events, [['render-live-price', true]], 'the same candle boundary schedules only one REST reconciliation');
}

assert.throws(() => createOkxLiveTickController({}), /OKX_LIVE_TICK_DEPS/);
console.log('PASS OKX live-tick controller: market binding, freshness gate, forming candle update, boundary reconciliation and dependency guards');
