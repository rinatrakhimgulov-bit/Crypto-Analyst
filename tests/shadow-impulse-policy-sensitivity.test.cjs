'use strict';

const assert = require('node:assert/strict');
const { VARIANTS, LOOKBACK_BARS, HORIZONS, directionalForwardReturn } =
  require('../tools/shadow_impulse_policy_sensitivity.cjs');

assert.equal(LOOKBACK_BARS, 260);
assert.deepEqual(HORIZONS, [5, 10, 20]);
assert.equal(VARIANTS.length, 17);
assert.equal(new Set(VARIANTS.map(item => item.id)).size, VARIANTS.length);
assert.equal(VARIANTS[0].id, 'baseline');

const pressure066 = VARIANTS.find(item => item.id === 'pressure_066_two_of_three');
const pressure050 = VARIANTS.find(item => item.id === 'pressure_050_two_of_three');
const pressure100 = VARIANTS.find(item => item.id === 'pressure_100_three_of_three');
assert.equal(pressure066.overrides.directional_pressure_min, 0.66);
assert.equal(pressure050.overrides.directional_pressure_min, 0.50);
assert.equal(pressure100.overrides.directional_pressure_min, 1.00);

for (const variant of VARIANTS) {
  const overrides = variant.overrides;
  if (overrides.window_bars !== undefined) assert.ok(overrides.window_bars >= 2 && overrides.window_bars <= 20);
  if (overrides.close_location_max !== undefined) assert.ok(overrides.close_location_max > 0 && overrides.close_location_max < 0.5);
  if (overrides.directional_pressure_min !== undefined) assert.ok(overrides.directional_pressure_min >= 0.5 && overrides.directional_pressure_min <= 1);
  if (overrides.impulse_displacement_atr !== undefined) assert.ok(overrides.impulse_displacement_atr > 0);
  if (overrides.range_expansion_min_atr !== undefined) assert.ok(overrides.range_expansion_min_atr > 0);
  if (overrides.volume_expansion_min_ratio !== undefined) assert.ok(overrides.volume_expansion_min_ratio > 0);
}

assert.equal(directionalForwardReturn('LONG', 100, 102, 1), 2);
assert.equal(directionalForwardReturn('SHORT', 100, 98, 1), 2);
assert.equal(directionalForwardReturn('LONG', 100, 98, 1), -2);
assert.equal(directionalForwardReturn('WAIT', 100, 102, 1), null);
assert.equal(directionalForwardReturn('LONG', 100, 102, 0), null);

process.stdout.write('PASS impulse policy sensitivity grid and outcome math\n');
