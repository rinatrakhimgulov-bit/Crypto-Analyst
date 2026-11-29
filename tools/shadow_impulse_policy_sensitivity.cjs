'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { analyze: analyzeShadow } = require('../src/analysis/shadow-decision-engine.js');
const {
  loadRows, runStructure, runZones, runSetups, runAnalyticalContext,
  runImpulseWithPolicy, FILES, LAG, IMPULSE_POLICY
} = require('./shadow_context_replay_base.cjs');

// All variants share identical candles, B7 candidates and non-impulse context.
const LOOKBACK_BARS = 260;
const HORIZONS = [5, 10, 20];
const VARIANTS = [
  { id: 'baseline', overrides: {} },
  { id: 'pressure_066_two_of_three', overrides: { directional_pressure_min: 0.66 } },
  { id: 'pressure_050_two_of_three', overrides: { directional_pressure_min: 0.50 } },
  { id: 'pressure_100_three_of_three', overrides: { directional_pressure_min: 1.00 } },
  { id: 'displacement_080_atr', overrides: { impulse_displacement_atr: 0.80 } },
  { id: 'displacement_100_atr', overrides: { impulse_displacement_atr: 1.00 } },
  { id: 'displacement_140_atr', overrides: { impulse_displacement_atr: 1.40 } },
  { id: 'window_2_bars', overrides: { window_bars: 2 } },
  { id: 'window_4_bars', overrides: { window_bars: 4 } },
  { id: 'window_5_bars', overrides: { window_bars: 5 } },
  { id: 'range_100_atr', overrides: { range_expansion_min_atr: 1.00 } },
  { id: 'range_140_atr', overrides: { range_expansion_min_atr: 1.40 } },
  { id: 'volume_125_ratio', overrides: { volume_expansion_min_ratio: 1.25 } },
  { id: 'volume_200_ratio', overrides: { volume_expansion_min_ratio: 2.00 } },
  { id: 'close_location_030', overrides: { close_location_max: 0.30 } },
  { id: 'close_location_040', overrides: { close_location_max: 0.40 } },
  { id: 'pressure_066_displacement_100', overrides: {
    directional_pressure_min: 0.66, impulse_displacement_atr: 1.00
  } }
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function increment(target, key, amount = 1) {
  target[key] = (target[key] || 0) + amount;
}
function directionalForwardReturn(direction, startClose, futureClose, atr) {
  if (!['LONG', 'SHORT'].includes(direction) ||
      ![startClose, futureClose, atr].every(Number.isFinite) || atr <= 0) return null;
  const sign = direction === 'LONG' ? 1 : -1;
  return Number((((futureClose - startClose) / atr) * sign).toFixed(6));
}
function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? Number(sorted[middle].toFixed(5)) :
    Number(((sorted[middle - 1] + sorted[middle]) / 2).toFixed(5));
}
function addOutcome(target, group, key, horizon, value) {
  if (!Number.isFinite(value)) return;
  target[group][key] ||= {};
  target[group][key][horizon] ||= [];
  target[group][key][horizon].push(value);
}
function summarizeOutcomes(groups) {
  const output = {};
  for (const [key, horizons] of Object.entries(groups)) {
    output[key] = {};
    for (const [horizon, values] of Object.entries(horizons)) {
      output[key][horizon] = {
        n: values.length,
        median_directional_return_atr: median(values),
        positive_rate: values.length ?
          Number((values.filter(value => value > 0).length / values.length).toFixed(4)) : null
      };
    }
  }
  return output;
}
function createAccumulator(variant) {
  return {
    id: variant.id,
    overrides: { ...variant.overrides },
    policy: { ...IMPULSE_POLICY, ...variant.overrides,
      version: variant.id === 'baseline' ? IMPULSE_POLICY.version :
        IMPULSE_POLICY.version + '-research-' + variant.id },
    snapshots: 0,
    impulse_classifications: {},
    evidence_flags: {
      displacement: { true: 0, false: 0, null: 0 },
      range_expansion: { true: 0, false: 0, null: 0 },
      directional_pressure: { true: 0, false: 0, null: 0 },
      volume_expansion: { true: 0, false: 0, null: 0 }
    },
    metric_samples: {
      displacement_atr: [], range_expansion_atr: [],
      directional_pressure: [], volume_ratio: []
    },
    candidate_count: 0,
    confirmed_count: 0,
    pending_count: 0,
    shadow_states: {},
    impulse_alignments: {},
    alignment_pairs: {},
    state_transitions_from_baseline: {},
    outcomes: { shadow_state: {}, impulse_alignment: {}, alignment_pair: {} }
  };
}
function recordImpulse(acc, impulse) {
  const event = impulse.event;
  increment(acc.impulse_classifications, event.classification);
  for (const key of Object.keys(acc.evidence_flags)) {
    const value = event.evidence_flags[key];
    const bucket = value === null ? 'null' : value ? 'true' : 'false';
    increment(acc.evidence_flags[key], bucket);
  }
  for (const [key, value] of Object.entries({
    displacement_atr: event.metrics.displacement_atr,
    range_expansion_atr: event.metrics.range_expansion_atr,
    directional_pressure: event.metrics.directional_pressure,
    volume_ratio: event.metrics.volume_ratio
  })) {
    if (Number.isFinite(value)) acc.metric_samples[key].push(value);
  }
}
function finishAccumulator(acc) {
  const metricSummary = {};
  for (const [key, values] of Object.entries(acc.metric_samples)) {
    const sorted = values.slice().sort((a, b) => a - b);
    metricSummary[key] = {
      n: values.length,
      median: median(values),
      p75: values.length ? Number(sorted[Math.floor((values.length - 1) * 0.75)].toFixed(5)) : null
    };
  }
  return {
    id: acc.id, overrides: acc.overrides, policy: acc.policy,
    snapshots: acc.snapshots,
    impulse_classifications: acc.impulse_classifications,
    evidence_flags: acc.evidence_flags,
    metric_summary: metricSummary,
    candidate_count: acc.candidate_count,
    confirmed_count: acc.confirmed_count,
    pending_count: acc.pending_count,
    shadow_states: acc.shadow_states,
    impulse_alignments: acc.impulse_alignments,
    alignment_pairs: acc.alignment_pairs,
    state_transitions_from_baseline: acc.state_transitions_from_baseline,
    forward_outcomes: {
      shadow_state: summarizeOutcomes(acc.outcomes.shadow_state),
      impulse_alignment: summarizeOutcomes(acc.outcomes.impulse_alignment),
      alignment_pair: summarizeOutcomes(acc.outcomes.alignment_pair)
    }
  };
}
function newSeriesAccumulator() {
  return {
    snapshots: 0,
    variants: Object.fromEntries(VARIANTS.map(variant => [variant.id, {
      impulse_classifications: {}, candidate_count: 0, shadow_states: {}, impulse_alignments: {}
    }]))
  };
}
function summarizeSeries(series) {
  const output = {};
  for (const [key, value] of Object.entries(series)) {
    output[key] = { snapshots: value.snapshots, variants: value.variants };
  }
  return output;
}

async function main() {
  const dataDir = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
  const metadataPath = path.join(dataDir, 'metadata.json');
  assert(fs.existsSync(metadataPath), 'BINANCE_ARCHIVE_METADATA_MISSING');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert(/Binance official public USD-M futures archive/.test(metadata.source || ''),
    'IMPULSE_REPLAY_SOURCE_NOT_BINANCE_UM');

  const accumulators = Object.fromEntries(VARIANTS.map(variant =>
    [variant.id, createAccumulator(variant)]));
  const seriesAccumulators = {};
  let sampledSnapshots = 0;

  for (const symbol of Object.keys(FILES)) {
    for (const timeframe of ['1h', '4h', '1d']) {
      const loaded = await loadRows(FILES[symbol][timeframe], timeframe);
      const rows = loaded.rows;
      const seriesKey = symbol + '/' + timeframe;
      const seriesAcc = newSeriesAccumulator();
      seriesAccumulators[seriesKey] = seriesAcc;

      for (let endIndex = LOOKBACK_BARS - 1; endIndex < rows.length; endIndex++) {
        const slice = rows.slice(endIndex - LOOKBACK_BARS + 1, endIndex + 1);
        const end = slice[slice.length - 1];
        const asOf = end.close_time_ms + LAG;
        const snapshotId = ['impulse-sensitivity', symbol, timeframe, end.open_time_ms].join(':');
        const structure = runStructure(slice, symbol, timeframe, asOf, snapshotId, 2,
          'binance-um-archive', 'binance');
        const zones = runZones(structure, symbol, timeframe);
        const setups = runSetups(structure, zones);
        const context = runAnalyticalContext(structure, zones, LOOKBACK_BARS);
        assert(context.zoneContext.zones.every(zone => zone.available_at_ms <= asOf),
          'ZONE_CONTEXT_LOOKAHEAD:' + snapshotId);
        assert(context.breakoutQuality.breakouts.every(item =>
          item.breakout_candle_close_time_ms <= asOf - LAG),
        'BREAKOUT_QUALITY_LOOKAHEAD:' + snapshotId);
        assert(context.impulse.event.window_end_close_time_ms <= asOf - LAG,
          'BASELINE_IMPULSE_LOOKAHEAD:' + snapshotId);

        const futureCloses = {};
        for (const horizon of HORIZONS) {
          futureCloses[horizon] = rows[endIndex + horizon] ? rows[endIndex + horizon].close : null;
        }
        const shadowInput = {
          snapshot_id: snapshotId, symbol, timeframe, analysis_as_of_ms: asOf,
          setups, regime: context.regime,
          breakout_quality: context.breakoutQuality, zone_context: context.zoneContext
        };
        const baselineDecisions = analyzeShadow({ ...shadowInput, impulse: context.impulse });
        assert(baselineDecisions.status === 'VALID', 'BASELINE_SHADOW_BLOCKED:' + snapshotId);
        const baselineStateBySetup = new Map(
          baselineDecisions.decisions.map(decision => [decision.setup_id, decision.shadow_state]));

        for (const variant of VARIANTS) {
          const acc = accumulators[variant.id];
          const seriesVariant = seriesAcc.variants[variant.id];
          const impulse = variant.id === 'baseline' ? context.impulse :
            runImpulseWithPolicy(structure, zones, context.zoneContext, {
              ...variant.overrides,
              version: IMPULSE_POLICY.version + '-research-' + variant.id
            });
          assert(impulse.snapshot_id === snapshotId && impulse.analysis_as_of_ms === asOf,
            'IMPULSE_SCOPE_MISMATCH:' + variant.id + ':' + snapshotId);
          assert(impulse.event.window_end_close_time_ms <= asOf - LAG,
            'IMPULSE_LOOKAHEAD:' + variant.id + ':' + snapshotId);
          const decisionResult = variant.id === 'baseline' ? baselineDecisions :
            analyzeShadow({ ...shadowInput, impulse });
          assert(decisionResult.status === 'VALID',
            'SHADOW_POLICY_BLOCKED:' + variant.id + ':' + snapshotId);
          acc.snapshots++;
          recordImpulse(acc, impulse);
          increment(seriesVariant.impulse_classifications, impulse.event.classification);

          const currentStateBySetup = new Map();
          for (const decision of decisionResult.decisions) {
            acc.candidate_count++;
            seriesVariant.candidate_count++;
            increment(acc.shadow_states, decision.shadow_state);
            increment(acc.impulse_alignments, decision.impulse_alignment);
            increment(acc.alignment_pairs, decision.regime_alignment + ' / ' + decision.impulse_alignment);
            increment(seriesVariant.shadow_states, decision.shadow_state);
            increment(seriesVariant.impulse_alignments, decision.impulse_alignment);
            currentStateBySetup.set(decision.setup_id, decision.shadow_state);
            const baselineState = baselineStateBySetup.get(decision.setup_id) || 'NOT_PRESENT';
            increment(acc.state_transitions_from_baseline, baselineState + ' -> ' + decision.shadow_state);

            if (decision.setup_status === 'CONFIRMED') {
              acc.confirmed_count++;
              for (const horizon of HORIZONS) {
                const outcome = directionalForwardReturn(
                  decision.direction, end.close, futureCloses[horizon], context.zoneContext.atr);
                addOutcome(acc.outcomes, 'shadow_state', decision.shadow_state, horizon, outcome);
                addOutcome(acc.outcomes, 'impulse_alignment', decision.impulse_alignment, horizon, outcome);
                addOutcome(acc.outcomes, 'alignment_pair',
                  decision.regime_alignment + ' / ' + decision.impulse_alignment, horizon, outcome);
              }
            } else if (decision.setup_status === 'PENDING') {
              acc.pending_count++;
            }
          }
          assert(currentStateBySetup.size === baselineStateBySetup.size,
            'B7_CANDIDATE_SET_CHANGED_BY_IMPULSE_POLICY:' + variant.id + ':' + snapshotId);
          for (const setupId of baselineStateBySetup.keys()) {
            assert(currentStateBySetup.has(setupId),
              'B7_CANDIDATE_ID_CHANGED_BY_IMPULSE_POLICY:' + variant.id + ':' + snapshotId);
          }
        }
        sampledSnapshots++;
        seriesAcc.snapshots++;
      }
    }
  }

  const variants = VARIANTS.map(variant => finishAccumulator(accumulators[variant.id]));
  const report = {
    report_version: 'shadow-impulse-policy-sensitivity-v1',
    generated_at: new Date().toISOString(),
    dataset: {
      source: metadata.source, base_url: metadata.base_url,
      market_type: metadata.market_type, checksum: metadata.checksum,
      captured_at: metadata.captured_at,
      series: metadata.series.map(item => ({
        symbol: item.symbol, timeframe: item.timeframe, rows: item.rows,
        start: item.start, end: item.end, archive_count: item.archive_count
      }))
    },
    scope: 'Research-only one-factor-at-a-time and limited interaction sensitivity of the Market Impulse Event Engine. Every closed candle is evaluated after a 260-bar warmup. No production policy is changed.',
    replay_parameters: {
      lookback_bars: LOOKBACK_BARS,
      breakout_quality_window_bars: LOOKBACK_BARS,
      sampling_mode: 'every_closed_candle',
      finality_safety_lag_ms: LAG
    },
    baseline_policy: { ...IMPULSE_POLICY },
    variants,
    summary: {
      series_count: Object.keys(seriesAccumulators).length,
      sampled_snapshots: sampledSnapshots,
      variant_count: variants.length,
      baseline: variants.find(item => item.id === 'baseline'),
      by_series: summarizeSeries(seriesAccumulators)
    },
    limitations: [
      'The replay uses Binance USD-M perpetual candles, not the application current Bybit provider feed.',
      'B1 quality is a synthetic VALID wrapper after structural CSV integrity checks; live provider timestamps and the production validator are not replayed.',
      'Candle finality uses the fixed 500ms research lag.',
      'Snapshots and candidate appearances overlap and are not independent observations.',
      'Forward close returns are descriptive labels, not trades or PnL; no entries, exits, fees, funding, slippage, leverage, expectancy or drawdown are modeled.',
      'Threshold variants are diagnostic sensitivity cases, not an optimization procedure or approved production settings.',
      'The tested window is a recent finite sample, not a multi-year regime study; results require independent out-of-sample validation.'
    ]
  };
  fs.writeFileSync('shadow_impulse_policy_sensitivity_report.json',
    JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify({
    report_version: report.report_version,
    sampled_snapshots: sampledSnapshots,
    variants: variants.map(item => ({
      id: item.id, classifications: item.impulse_classifications,
      shadow_states: item.shadow_states, impulse_alignments: item.impulse_alignments
    }))
  }, null, 2) + '\n');
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  });
}

module.exports = { VARIANTS, LOOKBACK_BARS, HORIZONS, directionalForwardReturn };
