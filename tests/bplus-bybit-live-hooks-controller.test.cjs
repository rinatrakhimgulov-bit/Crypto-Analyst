'use strict';
const assert = require('node:assert/strict');
const { createBybitLiveHooksController } = require('../src/app/runtime/bybit-live-hooks-controller.cjs');

const calls = [];
const previous = {
  onStatus: () => calls.push('previous-status'),
  onRecovered: () => calls.push('previous-recovered'),
  onTicker: () => calls.push('previous-ticker'),
  onKline: () => calls.push('previous-kline')
};
const hooks = {
  onStatus: () => calls.push('status'),
  onRecovered: () => calls.push('recovered'),
  onTicker: () => calls.push('ticker'),
  onKline: () => calls.push('kline')
};
const client = { hooks: { ...previous } };
const controller = createBybitLiveHooksController({ client, hooks });

assert.equal(controller.isAttached(), false);
assert.equal(controller.attach(), true);
assert.equal(controller.attach(), false, 'attach is idempotent');
for (const name of Object.keys(hooks)) assert.equal(client.hooks[name], hooks[name]);
client.hooks.onStatus();
client.hooks.onRecovered('reconnected', { source: 'test' });
client.hooks.onTicker({ lastPrice: 1 });
client.hooks.onKline({ close: 1 });
assert.deepEqual(calls, ['status', 'recovered', 'ticker', 'kline']);
assert.equal(controller.detach(), true);
assert.equal(controller.detach(), false, 'detach is idempotent');
assert.equal(controller.isAttached(), false);
for (const name of Object.keys(previous)) assert.equal(client.hooks[name], previous[name]);
for (const name of Object.keys(previous)) client.hooks[name]();
assert.deepEqual(calls.slice(-4), ['previous-status', 'previous-recovered', 'previous-ticker', 'previous-kline']);

{
  const c = { hooks: { ...previous } };
  const x = createBybitLiveHooksController({ client: c, hooks });
  x.attach();
  const replacement = () => calls.push('replacement');
  c.hooks.onTicker = replacement;
  x.detach();
  assert.equal(c.hooks.onTicker, replacement, 'detach must not clobber a later callback owner');
  assert.equal(c.hooks.onStatus, previous.onStatus);
}
assert.throws(() => createBybitLiveHooksController({}), /BYBIT_LIVE_HOOKS_DEPS/);
assert.throws(() => createBybitLiveHooksController({ client: { hooks: {} }, hooks: {} }), /BYBIT_LIVE_HOOKS_DEPS/);
console.log('PASS Bybit live hooks controller: callback isolation, idempotent attach/detach, restoration and ownership-safe cleanup');
