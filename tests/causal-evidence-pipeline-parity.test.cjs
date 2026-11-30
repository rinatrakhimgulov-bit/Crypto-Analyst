'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const standalone = fs.readFileSync('src/analysis/causal-evidence-pipeline.js', 'utf8').trim();
const entryStandalone = fs.readFileSync('src/analysis/entry-readiness-engine.js', 'utf8').trim();
const begin = '// BEGIN EMBEDDED CAUSAL EVIDENCE PIPELINE';
const end = '// END EMBEDDED CAUSAL EVIDENCE PIPELINE';
const startAt = html.indexOf(begin);
const endAt = html.indexOf(end, startAt + begin.length);
const entryBegin = '// BEGIN EMBEDDED ENTRY READINESS ENGINE';
const entryEnd = '// END EMBEDDED ENTRY READINESS ENGINE';
const entryStartAt = html.indexOf(entryBegin);
const entryEndAt = html.indexOf(entryEnd, entryStartAt + entryBegin.length);

test('embedded pipeline source exactly matches the standalone module', () => {
  assert.ok(startAt >= 0 && endAt > startAt, 'embedded pipeline markers must exist');
  const embedded = html.slice(startAt + begin.length, endAt)
    .split(/\r?\n/)
    .map(line => line.startsWith('    ') ? line.slice(4) : line)
    .join('\n')
    .trim();
  assert.equal(embedded, standalone);
});

test('embedded Entry Readiness source exactly matches the standalone module', () => {
  assert.ok(entryStartAt >= 0 && entryEndAt > entryStartAt, 'embedded Entry Readiness markers must exist');
  const embedded = html.slice(entryStartAt + entryBegin.length, entryEndAt)
    .split(/\r?\n/)
    .map(line => line.startsWith('    ') ? line.slice(4) : line)
    .join('\n')
    .trim();
  assert.equal(embedded, entryStandalone);
});

test('all inline application scripts parse with R2 engines embedded', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length >= 2);
  for (let i = 0; i < scripts.length; i++) {
    assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: 'inline-' + i + '.js' }));
  }
});

test('R2 rejection remains diagnostic and cannot block a valid core B2 result', () => {
  const runStart = html.indexOf('function runB2Analysis(dataset)');
  const runEnd = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', runStart);
  assert.ok(runStart >= 0 && runEnd > runStart);
  const runB2 = html.slice(runStart, runEnd);
  assert.ok(runB2.includes("status: 'VALID'"));
  assert.ok(!runB2.includes('status: causalEvidence.status'));
  assert.ok(runB2.includes('// R2 is diagnostic-only'));
  const panelStart = html.indexOf('function renderAdvancedAnalyticsPanel(result)');
  const panelEnd = html.indexOf('\n    function ', panelStart + 10);
  const panel = html.slice(panelStart, panelEnd);
  assert.ok(panel.includes('pipelineReasons'));
  assert.ok(panel.includes('Причины блокировки конвейера'));
});

test('runB2Analysis attaches the read-only evidence packet without changing the legacy decision engine', () => {
  const runStart = html.indexOf('function runB2Analysis(dataset)');
  const runEnd = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', runStart);
  assert.ok(runStart >= 0 && runEnd > runStart);
  const runB2 = html.slice(runStart, runEnd);
  assert.ok(runB2.includes('CausalEvidencePipeline.analyze'));
  assert.ok(runB2.includes('EntryReadinessEngine.analyze'));
  assert.ok(runB2.includes('entry_readiness: entryReadiness'));
  assert.ok(runB2.includes('entryReadiness, causalEvidence'));
  assert.ok(runB2.includes('causalEvidence'));
  const decisionStart = html.indexOf('const BasicAnalyticsEngine =');
  const decisionEnd = html.indexOf('\n    };', decisionStart);
  assert.ok(decisionStart >= 0 && decisionEnd > decisionStart, 'could not isolate BasicAnalyticsEngine');
  const legacyDecision = html.slice(decisionStart, decisionEnd);
  assert.ok(!legacyDecision.includes('CausalEvidencePipeline'));
  assert.ok(!legacyDecision.includes('causalEvidence'));
});
