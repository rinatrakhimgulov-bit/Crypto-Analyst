'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim());

assert.ok(scripts.length >= 2, 'expected inline application scripts');
for (let i = 0; i < scripts.length; i++) {
  assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: 'inline-script-' + i + '.js' }),
    'inline script ' + i + ' must parse');
}

const requiredSymbols = [
  'MarketRegimeEngine.analyze',
  'B2DZoneContextEngine.analyze',
  'B2EBreakoutQualityEngine.analyze',
  'MarketImpulseEventEngine.analyze',
  'ShadowDecisionEngine.analyze',
  'renderAdvancedAnalyticsPanel(b2Result)',
  'shadowDecision,',
  'Shadow Decision Layer'
];
for (const symbol of requiredSymbols) assert.ok(html.includes(symbol), 'missing integration symbol: ' + symbol);

for (const id of ['advancedAnalyticsCard', 'advancedAnalyticsStatus', 'advancedAnalyticsList']) {
  assert.ok(html.includes('id="' + id + '"'), 'missing read-only analytics UI element: ' + id);
}

assert.ok(html.includes('Влияние на решение') &&
  html.includes('LONG/SHORT/WAIT не изменяется'),
  'the UI must explicitly state that the new research layer does not change the existing decision');

assert.ok(html.includes('Интерпретация ретеста') &&
  html.includes('не самостоятельный сигнал LONG/SHORT'),
  'the UI must distinguish retest structure state from a standalone trade signal');

// Exercise the actual inline presentation helper without modifying decision authority.
const contextStart = html.indexOf('function describeTechnicalVisionContext(vision)');
const contextEnd = html.indexOf('function renderTechnicalVisionPanel(result)', contextStart);
assert.ok(contextStart >= 0 && contextEnd > contextStart);
const describeContext = vm.runInNewContext(html.slice(contextStart, contextEnd) + '\n;describeTechnicalVisionContext');
const context = (state, bias, decision = 'WAIT') => ({
  status: 'VALID', structure: { available: true, state },
  market_regime: bias == null ? null : { directional_bias: bias },
  vision_decision: decision
});
assert.equal(describeContext(context('UP', 'BULLISH')), 'Восходящая структура · режим согласован');
assert.equal(describeContext(context('DOWN', 'BEARISH')), 'Нисходящая структура · режим согласован');
assert.equal(describeContext(context('UP', 'BEARISH')), 'Восходящая структура · режим противоречит');
assert.equal(describeContext(context('DOWN', 'BULLISH')), 'Нисходящая структура · режим противоречит');
assert.equal(describeContext(context('UP', 'NEUTRAL')), 'Восходящая структура · режим нейтрален');
assert.equal(describeContext(context('DOWN', null)), 'Нисходящая структура · режим недоступен');
assert.equal(describeContext(context('UNESTABLISHED', 'BULLISH')), 'Структура не установлена · режим направленный');
assert.equal(describeContext(context('UNESTABLISHED', 'NEUTRAL')), 'Структурное направление не установлено');
assert.equal(describeContext(context('UNKNOWN', 'NEUTRAL')), 'Структурное направление не установлено');
assert.equal(describeContext({ ...context('UP', 'BULLISH'), status: 'BLOCKED' }), 'Недоступен');
assert.equal(describeContext(null), 'Недоступен');
assert.equal(describeContext(context('UP', 'BULLISH', 'WAIT')), describeContext(context('UP', 'BULLISH', 'LONG')));
assert.ok(html.includes('Контекст рынка (не вход)'));
process.stdout.write('PASS market context remains visible independently of scenario readiness\n');
const describeScenario = vm.runInNewContext(html.slice(contextStart, contextEnd) + '\n;describeTechnicalVisionScenario');
const scope = { status:'VALID', snapshot_id:'s', symbol:'BTCUSDT', timeframe:'1h', analysis_as_of_ms:1000 };
const vision = {...scope, vision_decision:'LONG', selected_setup_id:'x', invalidation:{setup_id:'x',level:90}, uncertainty_factors:['MTF_NOT_CALIBRATED']};
const shadow = {...scope, decisions:[{setup_id:'x',direction:'LONG',setup_status:'CONFIRMED',shadow_state:'ALIGNED',available_at_ms:999}]};
const entry = {...scope, assessments:[{setup_id:'x',direction:'LONG',setup_status:'CONFIRMED',shadow_state:'ALIGNED',available_at_ms:999,structural_invalidation_level:90,status:'MANUAL_REVIEW'}]};
const packet = {technicalVision:vision, shadowDecision:shadow, entryReadiness:entry};
assert.match(describeScenario(packet).readiness,/^MANUAL_REVIEW/);
assert.match(describeScenario(packet).uncertainty,/вероятность не откалибрована/);
assert.match(describeScenario(packet).maturity,/Подтверждён B7/);
assert.match(describeScenario({...packet,technicalVision:{...vision,vision_decision:'WAIT'}}).readiness,/^WAIT/);
assert.match(describeScenario({...packet,entryReadiness:{...entry,snapshot_id:'stale'}}).readiness,/^Недоступна/);
assert.match(describeScenario({...packet,entryReadiness:{...entry,assessments:[{...entry.assessments[0],structural_invalidation_level:91}]}}).readiness,/^Недоступна/);
assert.match(describeScenario({...packet,entryReadiness:{...entry,assessments:[{...entry.assessments[0],status:'INVALIDATED'}]}}).readiness,/^INVALIDATED/);
assert.match(describeScenario({...packet,entryReadiness:{...entry,assessments:[{...entry.assessments[0],status:'WAIT',reason_codes:['OPPOSING_ZONE_CONTEXT_UNAVAILABLE']}]}}).readiness,/OPPOSING_ZONE_CONTEXT_UNAVAILABLE/);
assert.match(describeScenario({...packet,shadowDecision:{...shadow,decisions:[...shadow.decisions,...shadow.decisions]}}).readiness,/^Недоступна/);
assert.equal(describeScenario(null).readiness,'Недоступна');
assert.ok(html.includes('Готовность к ручной проверке'));
process.stdout.write('PASS independent scenario state, readiness and uncalibrated uncertainty presentation\n');

const runStart = html.indexOf('function runB2Analysis(dataset)');
const runEnd = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', runStart);
assert.ok(runStart >= 0 && runEnd > runStart, 'could not isolate runB2Analysis');
const runB2 = html.slice(runStart, runEnd);
assert.ok(runB2.includes('regime, zoneContext, breakoutQuality, impulse'),
  'runB2Analysis must return all four analytical context results');

const decisionStart = html.indexOf('const BasicAnalyticsEngine =');
const decisionEnd = html.indexOf('function renderB2Panel', decisionStart);
assert.ok(decisionStart >= 0 && decisionEnd > decisionStart, 'could not isolate basic decision engine');
const basicDecision = html.slice(decisionStart, decisionEnd);
assert.ok(basicDecision.includes("decision: decision") || basicDecision.includes("decision,"),
  'the existing basic decision output must remain present');
assert.ok(!basicDecision.includes('result.regime') && !basicDecision.includes('result.impulse'),
  'research context must not be wired into the existing LONG/SHORT/WAIT decision engine');

process.stdout.write('PASS all inline scripts parse\n');
process.stdout.write('PASS all four research engines are wired into runB2Analysis\n');
process.stdout.write('PASS read-only analytical context panel is present\n');
process.stdout.write('PASS research layer is not wired into the existing basic decision engine\n');
