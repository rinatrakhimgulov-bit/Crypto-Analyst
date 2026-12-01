'use strict';
const assert = require('node:assert/strict');
const { createApplicationStartupController } = require('../src/app/runtime/application-startup-controller.cjs');

async function main() {
  const events = [];
  const errors = [];
  let market = { symbol: 'ETHUSDT', interval: '60' };
  const controller = createApplicationStartupController({
    initializeAuth: () => events.push('auth'),
    initializeJournal: () => { events.push('journal'); return Promise.reject(new Error('journal-init-failed')); },
    onJournalError: error => errors.push(error.message),
    loadAndAnalyze: force => events.push(['load', force]),
    startPeriodicPoll: () => events.push('poll-start'),
    stopPeriodicPoll: () => events.push('poll-stop'),
    okxPreview: true,
    okxTicker: {
      start: (symbol, interval) => events.push(['okx-start', symbol, interval]),
      stop: () => events.push('okx-stop')
    },
    getMarket: () => market
  });

  assert.equal(controller.isInitialized(), false);
  assert.equal(controller.isStarted(), false);
  assert.throws(() => controller.start(), /APPLICATION_STARTUP_NOT_INITIALIZED/);
  assert.equal(controller.initialize(), true);
  assert.equal(controller.initialize(), false, 'initialization is idempotent');
  assert.deepEqual(events, ['auth', 'journal']);
  await Promise.resolve();
  assert.deepEqual(errors, ['journal-init-failed'], 'journal initialization errors are routed to the existing status handler');

  assert.equal(controller.start(), true);
  assert.equal(controller.start(), false, 'start is idempotent');
  assert.equal(controller.isStarted(), true);
  assert.deepEqual(events.slice(2), [
    ['load', true],
    'poll-start',
    ['okx-start', 'ETHUSDT', '60']
  ]);
  assert.equal(controller.stop(), true);
  assert.equal(controller.stop(), false, 'stop is idempotent');
  assert.equal(controller.isStarted(), false);
  assert.deepEqual(events.slice(-2), ['poll-stop', 'okx-stop']);

  market = { symbol: 'BTCUSDT', interval: '240' };
  assert.equal(controller.start(), true, 'stopped runtime can be restarted with the latest market');
  assert.deepEqual(events.slice(-3), [['load', true], 'poll-start', ['okx-start', 'BTCUSDT', '240']]);
  controller.stop();

  {
    const bybitEvents = [];
    const bybit = createApplicationStartupController({
      initializeAuth: () => bybitEvents.push('auth'),
      initializeJournal: () => Promise.resolve(),
      onJournalError: () => {},
      loadAndAnalyze: force => bybitEvents.push(['load', force]),
      startPeriodicPoll: () => bybitEvents.push('poll-start'),
      stopPeriodicPoll: () => bybitEvents.push('poll-stop'),
      okxPreview: false,
      bybitWsClient: {
        start: (symbol, interval) => bybitEvents.push(['bybit-start', symbol, interval]),
        stop: manual => bybitEvents.push(['bybit-stop', manual])
      },
      getMarket: () => ({ symbol: 'BTCUSDT', interval: '240' })
    });
    bybit.initialize();
    bybit.start();
    bybit.stop();
    assert.deepEqual(bybitEvents, [
      'auth',
      ['load', true],
      'poll-start',
      ['bybit-start', 'BTCUSDT', '240'],
      'poll-stop',
      ['bybit-stop', true]
    ]);
  }

  {
    const rollback = [];
    const broken = createApplicationStartupController({
      initializeAuth: () => {},
      initializeJournal: () => Promise.resolve(),
      onJournalError: () => {},
      loadAndAnalyze: () => rollback.push('load'),
      startPeriodicPoll: () => { rollback.push('poll-start'); throw new Error('poll-start-failed'); },
      stopPeriodicPoll: () => rollback.push('poll-stop'),
      okxPreview: true,
      okxTicker: { start: () => rollback.push('okx-start'), stop: () => rollback.push('okx-stop') },
      getMarket: () => ({ symbol: 'BTCUSDT', interval: '240' })
    });
    broken.initialize();
    assert.throws(() => broken.start(), /poll-start-failed/);
    assert.deepEqual(rollback, ['load', 'poll-start', 'poll-stop']);
    assert.equal(broken.isStarted(), false);
  }

  assert.throws(() => createApplicationStartupController({}), /APPLICATION_STARTUP_DEPS/);
  console.log('PASS application startup controller: auth/journal initialization, idempotent market startup, polling/stream shutdown, latest-market restart and rollback');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
