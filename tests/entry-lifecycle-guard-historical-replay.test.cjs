'use strict';

const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');

const REPORT_PATH = 'setup_event_ledger_historical_replay_report.json';
const AGE_THRESHOLDS = [5, 10, 20, 50, 100, 150, 180, 240];

test('validates lifecycle guard policy sensitivity without promoting a threshold', () => {
  assert.ok(fs.existsSync(REPORT_PATH), 'SETUP_EVENT_LEDGER_REPORT_MISSING');
  const report = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
  for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
    for (const timeframe of ['1h', '4h', '1d']) {
      const ledger = report.series[symbol][timeframe].ledger;
      const policies = ledger.policy_sensitivity;
      assert.equal(policies.length, 2 + AGE_THRESHOLDS.length * 2);
      const baselineLocal = policies.find(p =>
        p.invalidation_mode === 'SNAPSHOT_LOCAL' && p.max_candidate_age_bars == null);
      const baselineLatch = policies.find(p =>
        p.invalidation_mode === 'LATCH_FIRST_INVALIDATION' && p.max_candidate_age_bars == null);
      assert.ok(baselineLocal);
      assert.ok(baselineLatch);
      assert.equal(baselineLocal.stale_by_age_count, 0);
      assert.equal(baselineLocal.invalidation_latched_count, 0);
      assert.equal(baselineLatch.invalidation_latched_count, ledger.events_ever_invalidated);
      assert.equal(baselineLatch.post_invalidation_nonterminal_observations,
        ledger.post_invalidation_nonterminal_observations);

      for (const mode of ['SNAPSHOT_LOCAL', 'LATCH_FIRST_INVALIDATION']) {
        let previousStale = Infinity;
        for (const threshold of AGE_THRESHOLDS) {
          const row = policies.find(p =>
            p.invalidation_mode === mode && p.max_candidate_age_bars === threshold);
          assert.ok(row, 'POLICY_ROW_MISSING:' + mode + ':' + threshold);
          assert.ok(row.stale_by_age_count <= previousStale,
            'STALE_COUNT_NOT_MONOTONIC:' + mode + ':' + threshold);
          previousStale = row.stale_by_age_count;
          assert.equal(row.production_decision_changed, false);
          assert.equal(row.probability_computed, false);
          assert.equal(Object.values(row.status_counts).reduce((a, b) => a + b, 0),
            ledger.diagnostics.event_count);
          if (mode === 'LATCH_FIRST_INVALIDATION') {
            assert.equal(row.invalidation_latched_count, ledger.events_ever_invalidated);
          } else {
            assert.equal(row.invalidation_latched_count, 0);
          }
        }
      }
    }
  }
});
