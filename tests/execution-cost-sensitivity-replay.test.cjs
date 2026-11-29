'use strict';

const assert = require('node:assert/strict');
const { COST_SCENARIOS_BPS, summarizeTrades, simulateSeries } =
  require('../tools/execution_cost_sensitivity_replay.cjs');

assert.equal(COST_SCENARIOS_BPS.length, 4);
assert.deepEqual(COST_SCENARIOS_BPS.map(x => x.round_trip_cost_bps), [0, 10, 16, 30]);

const summary = summarizeTrades([
  { net_return_bps: 20 }, { net_return_bps: -10 }, { net_return_bps: 5 }
]);
assert.equal(summary.trades, 3);
assert.equal(summary.wins, 2);
assert.equal(summary.losses, 1);
assert.equal(summary.win_rate, 0.6667);
assert.equal(summary.mean_net_return_bps, 5);
assert.equal(summary.cumulative_net_return_bps, 15);
assert.equal(summary.max_drawdown_bps, 10);

const rows = [];
const step = 3600000;
for (let i = 0; i < 450; i++) {
  const open = 100 + i * 0.2;
  rows.push({
    open_time_ms: i * step,
    close_time_ms: (i + 1) * step - 1,
    open, high: open + 1, low: open - 1, close: open + 0.5,
    volume_base: 100 + i, volume_quote: (100 + i) * open
  });
}
const fakeEngine = {
  analyze(dataset) {
    const n = dataset.closedCandles.length;
    return { decision: n === 400 ? 'LONG' : 'WAIT', metrics: {} };
  }
};
const meta = { symbol: 'BTCUSDT', timeframe: '1h', warmup_bars: 399, target_bars: 20 };
const result = simulateSeries(rows, meta, fakeEngine);
assert.equal(result.entry_policy, 'NEXT_CANDLE_OPEN_AFTER_CLOSED_SIGNAL');
assert.equal(result.exit_policy, 'HORIZON_CANDLE_CLOSE');
for (const h of [5, 10, 20]) {
  const scenarios = result.outcomes[h];
  assert.equal(scenarios.frictionless_reference.metrics.trades, 1);
  assert.equal(scenarios.base_cost.metrics.trades, 1);
  assert.ok(scenarios.base_cost.metrics.mean_net_return_bps <
    scenarios.frictionless_reference.metrics.mean_net_return_bps);
  assert.equal(result.trade_examples[h][0].entry_time_ms, rows[400].open_time_ms);
  assert.equal(result.trade_examples[h][0].exit_time_ms, rows[399 + h].close_time_ms);
}
process.stdout.write('Execution-cost sensitivity replay tests: PASS\\n');
