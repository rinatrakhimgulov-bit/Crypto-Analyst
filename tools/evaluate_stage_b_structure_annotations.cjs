'use strict';

const fs = require('node:fs');
const { evaluateStageBAnnotations } = require('../src/research/stage-b-annotation-evaluator.js');

function parseCsv(source) {
  const text = String(source).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error('STAGE_B_CSV_UNCLOSED_QUOTE');
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some(value => value !== '')) rows.push(row);
  }
  if (!rows.length) throw new Error('STAGE_B_CSV_EMPTY');
  const headers = rows.shift().map(value => value.trim());
  if (!headers.includes('sample_id')) throw new Error('STAGE_B_CSV_SAMPLE_ID_MISSING');
  return rows.map((values, index) => {
    if (values.length > headers.length) throw new Error('STAGE_B_CSV_COLUMN_COUNT_INVALID:' + (index + 2));
    const record = {};
    headers.forEach((header, i) => { record[header] = values[i] == null ? '' : values[i]; });
    return record;
  });
}

function main() {
  const [answerKeyPath, annotationsPath, outputPath] = process.argv.slice(2);
  if (!answerKeyPath || !annotationsPath) {
    throw new Error('Usage: node tools/evaluate_stage_b_structure_annotations.cjs <answer-key.json> <annotations.csv> [report.json]');
  }
  const answerKey = JSON.parse(fs.readFileSync(answerKeyPath, 'utf8'));
  const annotations = parseCsv(fs.readFileSync(annotationsPath, 'utf8'));
  const report = evaluateStageBAnnotations(answerKey, annotations);
  const target = outputPath || 'stage_b_structure_annotation_evaluation.json';
  fs.writeFileSync(target, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify({
    report: target,
    annotation_count: report.annotation_count,
    expected_sample_count: report.expected_sample_count,
    reviewed_sample_count: report.reviewed_sample_count,
    missing_sample_count: report.missing_sample_count,
    swing_highs: report.swing_highs,
    swing_lows: report.swing_lows,
    structure_state: report.structure_state,
    structure_events: report.structure_events,
    support_zones: report.support_zones,
    resistance_zones: report.resistance_zones,
    rising_support_rays: report.rising_support_rays,
    falling_resistance_rays: report.falling_resistance_rays,
    trendline_status: report.trendline_status,
    breakout_retest: report.breakout_retest
  }, null, 2) + '\n');
}

if (require.main === module) {
  try { main(); }
  catch (error) {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  }
}
module.exports = { parseCsv };
