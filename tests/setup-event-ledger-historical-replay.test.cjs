'use strict';

const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');

const REPORT_PATH = 'setup_event_ledger_historical_replay_report.json';

test('validates cross-snapshot setup event ledger historical replay report', () => {
  assert.ok(fs.existsSync(REPORT_PATH), 'SETUP_EVENT_LEDGER_REPORT_MISSING');
  const report = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
  assert.equal(report.report_version, 'setup-event-ledger-replay-v1');
  assert.match(report.dataset.source || '', /Binance official public USD-M futures archive/);
  assert.equal(report.dataset.series_count, 6);
  assert.equal(report.method.identity_key, 'provider_id|venue|symbol|timeframe|setup_id');
  assert.equal(report.method.outcome_status, 'NOT_EVALUATED');
  assert.equal(report.method.independence_claim, 'NONE');
  assert.ok(report.limitations.some(x => /synthetic replay wrapper/i.test(x)));
  assert.ok(report.limitations.some(x => /not the application live Bybit feed/i.test(x)));

  let snapshots = 0;
  let appearances = 0;
  let events = 0;
  let collapsed = 0;
  let transitions = 0;
  for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
    assert.ok(report.series[symbol], 'SERIES_MISSING:' + symbol);
    for (const timeframe of ['1h', '4h', '1d']) {
      const series = report.series[symbol][timeframe];
      assert.ok(series, 'TIMEFRAME_MISSING:' + symbol + ':' + timeframe);
      assert.equal(series.ledger.status, 'VALID');
      assert.equal(series.ledger.identity_scope, 'CROSS_SNAPSHOT_BY_SYMBOL_TIMEFRAME_SETUP_ID');
      assert.equal(series.ledger.outcome_status, 'NOT_EVALUATED');
      assert.equal(series.ledger.diagnostics.independence_claim, 'NONE');
      assert.equal(series.ledger.outcome_inferred_from_absence_count, 0);
      assert.ok(Object.keys(series.ledger.source_mode_counts).every(mode => mode === 'SYNTHETIC_REPLAY'));
      assert.equal(Object.values(series.ledger.source_mode_counts).reduce((a, b) => a + b, 0),
        series.ledger.diagnostics.event_count);
      assert.equal(
        series.ledger.diagnostics.collapsed_repeated_appearances,
        series.ledger.diagnostics.appearance_count - series.ledger.diagnostics.event_count
      );
      assert.ok(series.ledger.diagnostics.event_count <= series.ledger.diagnostics.appearance_count);
      assert.ok(series.ledger.events_ever_aligned <= series.ledger.diagnostics.event_count);
      assert.ok(series.ledger.events_ever_invalidated <= series.ledger.diagnostics.event_count);
      assert.ok(series.ledger.events_with_invalidation_reversion <= series.ledger.events_ever_invalidated);
      assert.ok(series.ledger.total_invalidation_reversions >= series.ledger.events_with_invalidation_reversion);
      assert.ok(series.ledger.events_ever_manual_review <= series.ledger.diagnostics.event_count);
      assert.equal(Object.values(series.ledger.transition_counts).reduce((a, b) => a + b, 0),
        series.ledger.diagnostics.transition_count);
      assert.ok(series.ledger.age_bars_at_last_observation.max >= series.ledger.age_bars_at_last_observation.median);
      assert.ok(series.ledger.observed_span_bars.max >= series.ledger.observed_span_bars.median);
      snapshots += series.ledger.diagnostics.input_packet_count;
      appearances += series.ledger.diagnostics.appearance_count;
      events += series.ledger.diagnostics.event_count;
      collapsed += series.ledger.diagnostics.collapsed_repeated_appearances;
      transitions += series.ledger.diagnostics.transition_count;
    }
  }

  assert.equal(report.summary.snapshot_count, snapshots);
  assert.equal(report.summary.candidate_appearances, appearances);
  assert.equal(report.summary.unique_setup_events, events);
  assert.equal(report.summary.repeated_appearances_collapsed, collapsed);
  assert.equal(report.summary.state_transitions, transitions);
  assert.equal(report.summary.unique_setup_events + report.summary.repeated_appearances_collapsed,
    report.summary.candidate_appearances);
  assert.ok(report.summary.snapshot_count > 0);
});
