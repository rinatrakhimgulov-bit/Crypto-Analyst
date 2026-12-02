'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createBybitWebSocketClient } = require('../src/data/bybit-websocket-client.cjs');

const legacy = fs.readFileSync(require.resolve('../src/app/legacy/fragment-005.jsfrag'), 'utf8');
const moduleSource = fs.readFileSync(require.resolve('../src/data/bybit-websocket-client.cjs'), 'utf8');
const start = legacy.indexOf('    const BybitWsClient = {');
const endMarker = '\n\n\n    // B2-A..B2-G research engines are inlined for the single-file iPhone prototype.';
const end = legacy.indexOf(endMarker, start);
const compat = moduleSource.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
assert.ok(start >= 0 && end > start && compat, 'Bybit WebSocket client parity boundaries');
assert.equal(compat[1].trim(), legacy.slice(start, end).trim(), 'transport implementation must remain byte-equivalent to the legacy body');

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.sent = [];
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    FakeWebSocket.instances.push(this);
  }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    if (this.onopen) this.onopen();
  }
  message(value) {
    if (this.onmessage) this.onmessage({ data: JSON.stringify(value) });
  }
  close(code = 1000, reason = 'test close') {
    this.readyState = FakeWebSocket.CLOSED;
    if (this.onclose) this.onclose({ code, reason, wasClean: true });
  }
}

function createHarness() {
  let timerId = 0;
  const activeTimers = new Map();
  const schedule = (kind) => (fn, delay) => {
    const id = ++timerId;
    activeTimers.set(id, { kind, fn, delay });
    return id;
  };
  const clear = (id) => activeTimers.delete(id);
  const windowListeners = new Map();
  const documentListeners = new Map();
  const window = {
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of windowListeners.get(type) || []) fn(event);
    }
  };
  const document = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!documentListeners.has(type)) documentListeners.set(type, new Set());
      documentListeners.get(type).add(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of documentListeners.get(type) || []) fn(event);
    }
  };
  const logs = [];
  const console = {
    log(...args) { logs.push(['log', ...args]); },
    warn(...args) { logs.push(['warn', ...args]); },
    error(...args) { logs.push(['error', ...args]); }
  };
  const client = createBybitWebSocketClient({
    window, document, navigator: { onLine: true }, WebSocket: FakeWebSocket,
    Date, console,
    setTimeout: schedule('timeout'), clearTimeout: clear,
    setInterval: schedule('interval'), clearInterval: clear
  });
  return { client, window, document, windowListeners, documentListeners, activeTimers, logs };
}

{
  const h = createHarness();
  const { client } = h;
  assert.equal(client.state.status, 'idle', 'factory must not connect as a side effect');
  assert.deepEqual(client.buildTopics('ethusdt', '60'), ['tickers.ETHUSDT', 'kline.60.ETHUSDT']);
  assert.deepEqual(client.buildTopics('ethusdt', '15'), ['tickers.ETHUSDT', 'kline.240.ETHUSDT']);
  const before = client.reconnectBaseMs;
  client.configure({ pingIntervalMs: 1234, reconnectBaseMs: 0, notASetting: 99 });
  assert.equal(client.pingIntervalMs, 1234);
  assert.equal(client.reconnectBaseMs, before, 'invalid zero reconnect base must be rejected');

  let statusEvents = 0;
  client.hooks.onStatus = () => { statusEvents += 1; };
  client.attachLifecycle();
  client.attachLifecycle();
  assert.equal(h.windowListeners.get('pagehide').size, 1, 'lifecycle attachment must be idempotent');
  assert.equal(h.windowListeners.get('pageshow').size, 1);
  assert.equal(h.windowListeners.get('online').size, 1);
  assert.equal(h.windowListeners.get('offline').size, 1);
  assert.equal(h.documentListeners.get('visibilitychange').size, 1);

  client.start('BTCUSDT', '240');
  assert.equal(FakeWebSocket.instances.length, 1);
  const socket = FakeWebSocket.instances[0];
  assert.equal(socket.url, 'wss://stream.bybit.com/v5/public/linear');
  assert.equal(client.state.status, 'connecting');
  socket.open();
  assert.equal(client.state.status, 'open');
  assert.ok(socket.sent.some(item => item.op === 'subscribe' && item.args.includes('tickers.BTCUSDT')));
  assert.ok(socket.sent.some(item => item.op === 'ping'));
  socket.message({ op: 'subscribe', success: true, req_id: 'ws-subscribe-1' });
  assert.ok(client.state.confirmedTopics.has('tickers.BTCUSDT'));
  assert.ok(client.state.confirmedTopics.has('kline.240.BTCUSDT'));
  socket.message({ op: 'pong', req_id: 'ws-ping-1' });
  assert.equal(client.state.pongsConfirmed, 1);
  assert.equal(client.state.awaitingPong, false);
  assert.ok(statusEvents > 0);

  client.setSubscription('ETHUSDT', '60');
  assert.ok(socket.sent.some(item => item.op === 'unsubscribe' && item.args.includes('tickers.BTCUSDT')));
  assert.ok(socket.sent.some(item => item.op === 'subscribe' && item.args.includes('tickers.ETHUSDT')));
  assert.equal(client.state.symbol, 'ETHUSDT');
  assert.equal(client.state.interval, '60');

  client.stop(true, 1000, 'test cleanup');
  assert.equal(client.state.status, 'closed');
  assert.equal(client.state.activeSockets, 0);
  assert.equal(client.state.ws, null);
  assert.equal(h.activeTimers.size, 0, 'stop must clear connection, heartbeat and watchdog timers');
}

{
  const h = createHarness();
  const a = h.client;
  const b = createBybitWebSocketClient({
    window: h.window, document: h.document, navigator: { onLine: true }, WebSocket: FakeWebSocket,
    Date, console: { log(){}, warn(){}, error(){} },
    setTimeout: (fn, delay) => 1, clearTimeout(){},
    setInterval: (fn, delay) => 2, clearInterval(){}
  });
  assert.notEqual(a.state, b.state, 'separate factories must not share socket state');
  assert.notEqual(a.hooks, b.hooks, 'separate factories must not share callback hooks');
  assert.throws(() => createBybitWebSocketClient({}), /dependencies incomplete/);
}

console.log('PASS Bybit WebSocket client: exact legacy parity, injected browser/timer dependencies, isolated state, subscriptions, ACK correlation, heartbeat, lifecycle idempotency and cleanup');
