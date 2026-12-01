'use strict';
const assert = require('node:assert/strict');
const { createApplicationBootstrap } = require('../src/app/bootstrap/application-bootstrap.cjs');

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.classes = new Set();
    this.handlers = new Map();
    this.classList = {
      toggle: (name, force) => {
        const enabled = force === undefined ? !this.classes.has(name) : Boolean(force);
        if (enabled) this.classes.add(name); else this.classes.delete(name);
        return enabled;
      },
      contains: name => this.classes.has(name)
    };
  }
  addEventListener(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.handlers.get(type)?.delete(handler); }
  closest(selector) {
    if (selector === 'button[data-symbol]' && this.dataset.symbol) return this;
    if (selector === 'button[data-tf]' && this.dataset.tf) return this;
    return null;
  }
  click(target = this) { for (const handler of this.handlers.get('click') || []) handler({ target }); }
  listenerCount() { return [...this.handlers.values()].reduce((n, set) => n + set.size, 0); }
}

function fixture({ okxPreview = true } = {}) {
  const symbolButtons = ['BTCUSDT', 'ETHUSDT'].map(symbol => new FakeElement({ symbol }));
  const timeframeButtons = ['60', '240', 'D'].map(tf => new FakeElement({ tf }));
  const symbolSegment = new FakeElement();
  const timeframeSegment = new FakeElement();
  const document = {
    getElementById(id) {
      return id === 'symbolSeg' ? symbolSegment : id === 'tfSeg' ? timeframeSegment : null;
    },
    querySelectorAll(selector) {
      return selector === '#symbolSeg button' ? symbolButtons :
        selector === '#tfSeg button' ? timeframeButtons : [];
    }
  };
  const window = {};
  const state = { symbol: 'BTCUSDT', interval: '240' };
  const events = [];
  const chartControlsController = {
    attach() { events.push('chart-attach'); return true; },
    detach() { events.push('chart-detach'); return true; },
    sync() {}
  };
  const okxLiveTickController = { handleTick() {} };
  const marketSelectionController = {
    select(symbol, interval) {
      events.push(['select', symbol, interval]);
      state.symbol = symbol;
      state.interval = interval;
      return true;
    }
  };
  const marketLifecycleController = {
    attach() { events.push('lifecycle-attach'); return true; },
    detach() { events.push('lifecycle-detach'); return true; }
  };
  const bybitWsClient = {
    attachLifecycle() { events.push('bybit-lifecycle-attach'); },
    detachLifecycle() { events.push('bybit-lifecycle-detach'); }
  };
  const calls = [];
  const bootstrap = createApplicationBootstrap({
    document,
    window,
    state,
    chart: {},
    makeKey: () => 'key',
    okxPreview,
    okxTicker: { start() {}, stop() {} },
    bybitWsClient,
    resetStageBMtf: () => {},
    loadAndAnalyze: () => {},
    freshLiveTicker: () => null,
    renderLivePrice: () => {},
    scheduleLiveRestReconciliation: () => {},
    intervalToMs: () => 60000,
    createChartControlsController: deps => { calls.push(['chart', deps]); return chartControlsController; },
    createOkxLiveTickController: deps => { calls.push(['tick', deps]); return okxLiveTickController; },
    createMarketSelectionController: deps => { calls.push(['selection', deps]); return marketSelectionController; },
    createMarketLifecycleController: deps => { calls.push(['lifecycle', deps]); return marketLifecycleController; }
  });
  return { bootstrap, events, calls, state, window, symbolButtons, timeframeButtons, symbolSegment, timeframeSegment };
}

{
  const f = fixture({ okxPreview: true });
  assert.deepEqual(f.calls.map(x => x[0]), ['chart', 'tick', 'selection', 'lifecycle']);
  assert.equal(f.bootstrap.okxLiveTickController.handleTick instanceof Function, true);
  assert.equal(f.bootstrap.attach(), true);
  assert.equal(f.bootstrap.attach(), false, 'attach is idempotent');
  assert.deepEqual(f.events, ['chart-attach', 'lifecycle-attach']);
  assert.equal(f.window.__BplusSelectChartMarket, f.bootstrap.selectChartMarket);

  assert.equal(f.bootstrap.selectChartMarket('ETHUSDT', '60'), true);
  assert.equal(f.state.symbol, 'ETHUSDT');
  assert.equal(f.state.interval, '60');
  assert.equal(f.symbolButtons[1].classList.contains('active'), true);
  assert.equal(f.timeframeButtons[0].classList.contains('active'), true);

  f.symbolSegment.click(f.symbolButtons[0]);
  assert.equal(f.state.symbol, 'BTCUSDT', 'symbol segment event delegates through the composition root');
  f.timeframeSegment.click(f.timeframeButtons[2]);
  assert.equal(f.state.interval, 'D', 'timeframe segment event delegates through the composition root');

  assert.equal(f.bootstrap.detach(), true);
  assert.equal(f.bootstrap.detach(), false, 'detach is idempotent');
  assert.deepEqual(f.events.slice(-2), ['chart-detach', 'lifecycle-detach']);
  assert.equal(f.symbolSegment.listenerCount(), 0);
  assert.equal(f.timeframeSegment.listenerCount(), 0);
  assert.equal(f.window.__BplusSelectChartMarket, undefined);
}

{
  const f = fixture({ okxPreview: false });
  assert.deepEqual(f.calls.map(x => x[0]), ['chart', 'tick', 'selection']);
  f.bootstrap.attach();
  assert.ok(f.events.includes('bybit-lifecycle-attach'));
  assert.ok(!f.events.includes('lifecycle-attach'));
  f.bootstrap.detach();
  assert.ok(f.events.includes('bybit-lifecycle-detach'));
}

assert.throws(() => createApplicationBootstrap({}), /APPLICATION_BOOTSTRAP_DEPS/);
console.log('PASS application bootstrap: controller composition, market selection bindings, venue lifecycle and idempotent attach/detach');
