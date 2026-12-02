'use strict';
const assert = require('node:assert/strict');
const { createApplicationBootstrap } = require('../src/app/bootstrap/application-bootstrap.cjs');
const { createBybitLiveHooksController } = require('../src/app/runtime/bybit-live-hooks-controller.cjs');
const { createApplicationStartupController } = require('../src/app/runtime/application-startup-controller.cjs');

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.children = [];
    this.parentNode = null;
    this.textContent = '';
    this.type = '';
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
  appendChild(node) { node.parentNode = this; this.children.push(node); return node; }
  removeChild(node) { const i = this.children.indexOf(node); if (i >= 0) this.children.splice(i, 1); node.parentNode = null; return node; }
  listenerCount() { return [...this.handlers.values()].reduce((n, set) => n + set.size, 0); }
}

function fixture({ okxPreview = true } = {}) {
  const symbolButtons = ['BTCUSDT', 'ETHUSDT'].map(symbol => new FakeElement({ symbol }));
  const timeframeButtons = ['60', '240', 'D'].map(tf => new FakeElement({ tf }));
  const symbolSegment = new FakeElement();
  const timeframeSegment = new FakeElement();
  const stageBMtfButton = new FakeElement();
  const document = {
    createElement: () => new FakeElement(),
    getElementById(id) {
      return id === 'symbolSeg' ? symbolSegment : id === 'tfSeg' ? timeframeSegment : id === 'stageBMtfBtn' ? stageBMtfButton : null;
    },
    querySelectorAll(selector) {
      return selector === '#symbolSeg button' ? [...symbolButtons, ...symbolSegment.children] :
        selector === '#tfSeg button' ? timeframeButtons : [];
    }
  };
  const windowListeners = new Map();
  const window = {
    addEventListener(type, handler) { if (!windowListeners.has(type)) windowListeners.set(type, new Set()); windowListeners.get(type).add(handler); },
    removeEventListener(type, handler) { windowListeners.get(type)?.delete(handler); },
    dispatchEvent(event) { for (const handler of windowListeners.get(event.type) || []) handler(event); return true; },
    listenerCount(type) { return windowListeners.get(type)?.size || 0; }
  };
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
  const previousHooks = { onStatus:()=>events.push('old-status'), onRecovered:()=>events.push('old-recovered'), onTicker:()=>events.push('old-ticker'), onKline:()=>events.push('old-kline') };
  const bybitWsClient = {
    hooks: { ...previousHooks },
    attachLifecycle() { events.push('bybit-lifecycle-attach'); },
    detachLifecycle() { events.push('bybit-lifecycle-detach'); },
    start(symbol,interval) { events.push(['bybit-start',symbol,interval]); },
    stop(manual) { events.push(['bybit-stop',manual]); }
  };
  const bybitHooks = {
    onStatus:()=>events.push('status'),
    onRecovered:()=>events.push('recovered'),
    onTicker:()=>events.push('ticker'),
    onKline:()=>events.push('kline')
  };
  const calls = [];
  const loads = [];
  const bootstrap = createApplicationBootstrap({
    document,
    window,
    state,
    chart: {},
    makeKey: () => 'key',
    okxPreview,
    okxTicker: { start(symbol,interval) { events.push(['okx-start',symbol,interval]); }, stop() { events.push('okx-stop'); } },
    bybitWsClient,
    createBybitLiveHooksController,
    bybitHooks,
    createApplicationStartupController,
    initializeAuth:()=>events.push('auth-init'),
    initializeJournal:()=>{events.push('journal-init');return Promise.resolve();},
    onJournalError:error=>events.push(['journal-error',error.message]),
    startPeriodicPoll:()=>events.push('poll-start'),
    stopPeriodicPoll:()=>events.push('poll-stop'),
    stageBMtfController: {
      reset: () => events.push('reset-mtf'),
      run: () => events.push(['run-mtf'])
    },
    loadAndAnalyze: (...args) => loads.push(args),
    freshLiveTicker: () => null,
    renderLivePrice: () => {},
    scheduleLiveRestReconciliation: () => {},
    intervalToMs: () => 60000,
    createChartControlsController: deps => { calls.push(['chart', deps]); return chartControlsController; },
    createOkxLiveTickController: deps => { calls.push(['tick', deps]); return okxLiveTickController; },
    createMarketSelectionController: deps => { calls.push(['selection', deps]); return marketSelectionController; },
    createMarketLifecycleController: deps => { calls.push(['lifecycle', deps]); return marketLifecycleController; }
  });
  return { bootstrap, events, calls, loads, state, window, bybitWsClient, previousHooks, bybitHooks, symbolButtons, timeframeButtons, symbolSegment, timeframeSegment, stageBMtfButton };
}

{
  const f = fixture({ okxPreview: true });
  assert.deepEqual(f.calls.map(x => x[0]), ['chart', 'tick', 'selection', 'lifecycle']);
  assert.equal(f.bootstrap.okxLiveTickController.handleTick instanceof Function, true);
  assert.equal(f.bootstrap.initialize(), true);
  assert.equal(f.bootstrap.initialize(), false);
  assert.deepEqual(f.events.slice(0,2), ['auth-init','journal-init']);
  assert.equal(f.bootstrap.attach(), true);
  assert.equal(f.bootstrap.attach(), false, 'attach is idempotent');
  assert.deepEqual(f.events.slice(2), ['chart-attach', 'lifecycle-attach']);
  f.stageBMtfButton.click();
  assert.deepEqual(f.events[4], ['run-mtf'], 'MTF action is delegated to the isolated diagnostic controller');
  f.calls.find(x=>x[0]==='selection')[1].resetStageBMtf();
  assert.ok(f.events.includes('reset-mtf'), 'market selection cancels and clears the active MTF diagnostic');
  assert.equal(f.bootstrap.start(), true);
  assert.equal(f.bootstrap.start(), false);
  assert.deepEqual(f.loads, [[true]]);
  f.calls.find(x=>x[0]==='chart')[1].onRefresh();
  assert.deepEqual(f.loads, [[true],[false]], 'startup loads the selected market and chart refresh requests a non-forced refresh');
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
  f.window.dispatchEvent({ type: 'ca-scan-open', detail: { symbol: 'SOLUSDT', interval: '60' } });
  assert.equal(f.state.symbol, 'SOLUSDT', 'scanner open event selects an instrument outside the starter buttons');
  assert.equal(f.state.interval, '60');
  assert.equal(f.symbolSegment.children.length, 1);
  assert.equal(f.symbolSegment.children[0].dataset.symbol, 'SOLUSDT');
  assert.equal(f.symbolSegment.children[0].classList.contains('active'), true);
  f.window.dispatchEvent({ type: 'ca-scan-open', detail: { symbol: 'BNBUSDT', interval: '240' } });
  assert.equal(f.state.symbol, 'BNBUSDT');
  assert.equal(f.symbolSegment.children.length, 1, 'only one dynamic scanner symbol button is retained');
  assert.equal(f.symbolSegment.children[0].dataset.symbol, 'BNBUSDT');
  f.window.dispatchEvent({ type: 'ca-scan-open', detail: { symbol: 'NOT-A-MARKET', interval: '240' } });
  assert.equal(f.state.symbol, 'BNBUSDT', 'invalid scanner event is ignored');
  assert.equal(f.window.listenerCount('ca-scan-open'), 1);

  assert.equal(f.bootstrap.stop(), true);
  assert.equal(f.bootstrap.stop(), false, 'startup stop is idempotent');
  assert.equal(f.bootstrap.detach(), true);
  assert.equal(f.bootstrap.detach(), false, 'detach is idempotent');
  assert.deepEqual(f.events.slice(-2), ['chart-detach', 'lifecycle-detach']);
  assert.equal(f.symbolSegment.listenerCount(), 0);
  assert.equal(f.timeframeSegment.listenerCount(), 0);
  assert.equal(f.window.__BplusSelectChartMarket, undefined);
  assert.equal(f.window.listenerCount('ca-scan-open'), 0, 'scanner event listener is removed on detach');
  const mtfCalls = f.events.filter(x => Array.isArray(x) && x[0] === 'run-mtf').length;
  f.stageBMtfButton.click();
  assert.equal(f.events.filter(x => Array.isArray(x) && x[0] === 'run-mtf').length, mtfCalls, 'detached MTF listener is removed');
  f.window.dispatchEvent({ type: 'ca-scan-open', detail: { symbol: 'ADAUSDT', interval: '60' } });
  assert.equal(f.state.symbol, 'BNBUSDT', 'detached workspace ignores scanner events');
}

{
  const f = fixture({ okxPreview: false });
  assert.deepEqual(f.calls.map(x => x[0]), ['chart', 'tick', 'selection']);
  f.bootstrap.initialize();
  f.bootstrap.attach();
  f.bootstrap.start();
  assert.ok(f.events.includes('bybit-lifecycle-attach'));
  assert.ok(!f.events.includes('lifecycle-attach'));
  assert.equal(f.bootstrap.bybitLiveHooksController.isAttached(), true);
  for (const name of Object.keys(f.bybitHooks)) assert.equal(f.bybitWsClient.hooks[name], f.bybitHooks[name]);
  f.bybitWsClient.hooks.onStatus();
  assert.ok(f.events.includes('status'));
  f.bootstrap.stop();
  f.bootstrap.detach();
  assert.ok(f.events.includes('bybit-lifecycle-detach'));
  assert.equal(f.bootstrap.bybitLiveHooksController.isAttached(), false);
  for (const name of Object.keys(f.previousHooks)) assert.equal(f.bybitWsClient.hooks[name], f.previousHooks[name]);
}

assert.throws(() => createApplicationBootstrap({}), /APPLICATION_BOOTSTRAP_DEPS/);
console.log('PASS application bootstrap: controller composition, market selection bindings, Bybit live hooks, venue lifecycle and idempotent attach/detach');
