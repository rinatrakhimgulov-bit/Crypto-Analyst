'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { projectionParity, timeframeWindow } = require('../tools/b2fg_dense_mtf_projection_replay.cjs');

test('daily-boundary MTF window contains exactly the last 160 closed candles', () => {
  const step = 3600000;
  const rows = Array.from({ length: 200 }, (_, i) => ({
    open_time_ms: i * step,
    close_time_ms: (i + 1) * step
  }));
  const cutoff = 200 * step + 500;
  const selected = timeframeWindow(rows, '1h', cutoff, 'BTCUSDT', 'fixture');
  assert.equal(selected.length, 160);
  assert.equal(selected[0].open_time_ms, 40 * step);
  assert.equal(selected[159].open_time_ms, 199 * step);
});

test('B2-G projection parity checks exact identity for every projected layer', () => {
  const structure = {
    c: {
      pivots: [{ pivot_id: 'p1' }],
      raw_pivots: [
        { pivot_id: 'p2', sequence_status: 'SUPERSEDED_FOR_SEQUENCE' },
        { pivot_id: 'p3', sequence_status: 'AMBIGUOUS_FOR_SEQUENCE' }
      ],
      events: [{ event_id: 'e1' }]
    }
  };
  const zones = {
    d: {
      zones: [{ zone_id: 'z1' }],
      candidate_levels: [{ candidate_id: 'c1' }]
    },
    e: { lifecycles: [{ lifecycle_id: 'l1' }] }
  };
  const projection = {
    swing_markers: [{ id: 'p1' }],
    superseded_pivots: [{ id: 'p2' }],
    ambiguous_pivots: [{ id: 'p3' }],
    structure_events: [{ id: 'e1' }],
    zones: [{ id: 'z1' }],
    candidate_levels: [{ id: 'c1' }],
    retest_lifecycles: [{ id: 'l1' }]
  };
  const result = projectionParity(structure, zones, projection);
  assert.ok(Object.values(result).every(x => x.exact_identity_parity));
  projection.zones[0].id = 'wrong';
  assert.equal(projectionParity(structure, zones, projection).zones.exact_identity_parity, false);
});
