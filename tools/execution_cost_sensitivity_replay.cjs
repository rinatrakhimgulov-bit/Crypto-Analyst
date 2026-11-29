'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  readSeriesCsv, loadProductionEngine, buildDataset,
  WINDOW_BARS, SCORE_WARMUP_BARS, HORIZONS
} = require('./basic_baseline_historical_replay.cjs');

const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const REPORT_PATH = process.env.EXECUTION_COST_REPORT_PATH || 'execution_cost_replay_report.json';
const HTML_PATH = process.env.BASIC_BASELINE_HTML_PATH || 'CryptoAnalyst_StageA_S6_updated.html';
const COST_SCENARIOS_BPS = [
  { id: 'frictionless_reference', round_trip_cost_bps: 0 },
  { id: 'low_cost', round_trip_cost_bps: 10 },
  { id: 'base_cost', round_trip_cost_bps: 16 },
  { id: 'stress_cost', round_trip_cost_bps: 30 }
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(4));
}
function summarizeTrades(trades) {
  const net = trades.map(x => x.net_return_bps);
  const wins = net.filter(x => x > 0);
  const losses = net.filter(x => x < 0);
  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  for (const value of net) {
    equity += value;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak - equity);
  }
  const grossProfit = wins.reduce((sum, x) => sum + x, 0);
  const grossLoss = Math.abs(losses.reduce((sum, x) => sum + x, 0));
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    win_rate: trades.length ? Number((wins.length / trades.length).toFixed(4)) : null,
    mean_net_return_bps: trades.length ? Number((net.reduce((a, b) => a + b, 0) / trades.length).toFixed(4)) : null,
    median_net_return_bps: median(net),
    profit_factor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(4)) : grossProfit > 0 ? null : 0,
    cumulative_net_return_bps: Number(equity.toFixed(4)),
    max_drawdown_bps: Number(maxDrawdown.toFixed(4))
  };
}
function simulateSeries(rows, meta, engine) {
  const tradesByHorizon = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const lastExitIndex = Object.fromEntries(HORIZONS.map(h => [h, -Infinity]));
  let activeDirection = null;
  let decisions = { LONG: 0, SHORT: 0, WAIT: 0 };
  let signals = 0;
  const end = meta.warmup_bars + meta.target_bars;
  assert(rows.length >= end + Math.max(...HORIZONS), 'FORWARD_LABEL_BUFFER_TOO_SHORT');
  for (let index = meta.warmup_bars; index < end; index++) {
    const prefix = rows.slice(Math.max(0, index - WINDOW_BARS + 1), index + 1);
    assert(prefix.length === WINDOW_BARS, 'PRODUCTION_WINDOW_LENGTH_MISMATCH');
    const dataset = buildDataset(prefix, meta.symbol, meta.timeframe);
    const analysis = engine.analyze(dataset);
    const decision = analysis && ['LONG', 'SHORT', 'WAIT'].includes(analysis.decision)
      ? analysis.decision : 'WAIT';
    decisions[decision]++;
    const firstInEpisode = decision !== 'WAIT' && decision !== activeDirection;
    if (decision !== 'WAIT') {
      signals++;
      activeDirection = decision;
    } else {
      activeDirection = null;
    }
    if (!firstInEpisode) continue;
    const entryIndex = index + 1;
    const entry = rows[entryIndex];
    if (!entry || !Number.isFinite(entry.open) || entry.open <= 0) continue;
    for (const horizon of HORIZONS) {
      const exitIndex = index + horizon;
      if (index <= lastExitIndex[horizon]) continue;
      const exit = rows[exitIndex];
      if (!exit || !Number.isFinite(exit.close) || exit.close <= 0) continue;
      const sign = decision === 'LONG' ? 1 : -1;
      const gross = sign * ((exit.close - entry.open) / entry.open) * 10000;
      for (const scenario of COST_SCENARIOS_BPS) {
        tradesByHorizon[horizon].push({
          direction: decision,
          signal_candle_open_ms: rows[index].open_time_ms,
          entry_time_ms: entry.open_time_ms,
          exit_time_ms: exit.close_time_ms,
          entry_price: entry.open,
          exit_price: exit.close,
          gross_return_bps: Number(gross.toFixed(4)),
          round_trip_cost_bps: scenario.round_trip_cost_bps,
          net_return_bps: Number((gross - scenario.round_trip_cost_bps).toFixed(4)),
          cost_scenario: scenario.id
        });
      }
      lastExitIndex[horizon] = exitIndex;
    }
  }
  const scenarioResults = {};
  for (const horizon of HORIZONS) {
    scenarioResults[horizon] = {};
    for (const scenario of COST_SCENARIOS_BPS) {
      const trades = tradesByHorizon[horizon].filter(x => x.cost_scenario === scenario.id);
      scenarioResults[horizon][scenario.id] = {
        assumptions: scenario,
        metrics: summarizeTrades(trades)
      };
    }
  }
  return {
    symbol: meta.symbol,
    timeframe: meta.timeframe,
    scored_snapshots: meta.target_bars,
    decisions,
    signal_appearances: signals,
    entry_policy: 'NEXT_CANDLE_OPEN_AFTER_CLOSED_SIGNAL',
    exit_policy: 'HORIZON_CANDLE_CLOSE',
    overlap_policy: 'GREEDY_NON_OVERLAPPING_TRADES_PER_HORIZON',
    outcomes: scenarioResults,
    trade_examples: Object.fromEntries(HORIZONS.map(h => [h,
      tradesByHorizon[h].filter(x => x.cost_scenario === 'base_cost').slice(0, 10)
    ]))
  };
}
function main() {
  const metadataPath = path.join(DATA_DIR, 'metadata.json');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert(Array.isArray(metadata.series) && metadata.series.length === 6, 'EXPECTED_SIX_SERIES');
  const engine = loadProductionEngine(HTML_PATH);
  const results = [];
  for (const meta of metadata.series) {
    const suffix = ({ '1h': '60', '4h': '240', '1d': 'D' })[meta.timeframe];
    assert(suffix, 'UNSUPPORTED_TIMEFRAME');
    const rows = readSeriesCsv(path.join(DATA_DIR, meta.symbol + '_' + suffix + '.csv'),
      ({ '1h': 3600000, '4h': 14400000, '1d': 86400000 })[meta.timeframe]);
    assert(rows.length === meta.rows, 'METADATA_ROW_COUNT_MISMATCH');
    results.push(simulateSeries(rows, meta, engine));
  }
  const report = {
    schema_version: '1.0.0-execution-cost-sensitivity-replay',
    generated_at_utc: new Date().toISOString(),
    classification: 'DEVELOPMENT_EXECUTION_PROXY_NOT_PROFITABILITY_EVIDENCE',
    source: metadata.source,
    code: {
      git_commit: (() => { try { return require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) { return null; } })(),
      html_sha256: sha256File(HTML_PATH),
      dataset_manifest_sha256: sha256File(metadataPath)
    },
    protocol: {
      symbols: ['BTCUSDT', 'ETHUSDT'],
      timeframes: ['1h', '4h', '1d'],
      rolling_closed_candle_input_bars: WINDOW_BARS,
      warmup_bars: SCORE_WARMUP_BARS,
      decision_uses_only_closed_candles: true,
      entry: 'next candle open; avoids assuming a fill at the already-closed signal candle price',
      exit: 'horizon candle close; no stop, target, liquidation or intrabar fill model',
      horizons_bars: HORIZONS,
      overlap: 'one greedy non-overlapping trade per horizon; first signal in each consecutive direction episode',
      costs_bps_round_trip: COST_SCENARIOS_BPS,
      funding: 'NOT_INCLUDED; historical funding is not present in the pinned OHLCV archive',
      leverage: 'NOT_INCLUDED; returns are unlevered price returns, not margin ROI',
      spread_and_slippage: 'represented only by bundled round-trip cost scenarios, not measured order-book execution',
      limitations: [
        'This is a cost-sensitivity proxy, not a complete futures backtest.',
        'No historical funding, order-book spread, market impact, latency, partial fills, stop/target execution or liquidation model.',
        'Fee assumptions are scenarios, not a claim about the user account fee tier.',
        'The replay uses Binance USD-M OHLCV and a synthetic historical quality wrapper, not live Bybit execution.',
        'Development data has been examined; this is not a blind holdout.'
      ]
    },
    series: results
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('Execution-cost sensitivity replay complete: ' + results.length + ' series\n');
}
if (require.main === module) {
  try { main(); } catch (error) {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  }
}
module.exports = { COST_SCENARIOS_BPS, summarizeTrades, simulateSeries };
