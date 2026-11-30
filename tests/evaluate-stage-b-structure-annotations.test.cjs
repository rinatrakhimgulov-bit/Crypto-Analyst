'use strict';

const assert = require('node:assert/strict');
const { parseCsv } = require('../tools/evaluate_stage_b_structure_annotations.cjs');

const rows = parseCsv('\uFEFFsample_id,reviewer,notes\r\nS1,R,"price, wick and \""\"retest\""\""\r\nS2,R,"line one\nline two"\r\n');
assert.equal(rows.length, 2);
assert.equal(rows[0].sample_id, 'S1');
assert.equal(rows[0].notes, 'price, wick and "retest"');
assert.equal(rows[1].notes, 'line one\nline two');
assert.throws(() => parseCsv('reviewer,notes\nR,x\n'), /STAGE_B_CSV_SAMPLE_ID_MISSING/);
assert.throws(() => parseCsv('sample_id,notes\nS1,"unterminated'), /STAGE_B_CSV_UNCLOSED_QUOTE/);
console.log('Stage B annotation CSV parser: deterministic assertions PASS');
