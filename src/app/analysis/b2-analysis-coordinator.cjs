'use strict';

// The runtime owns the AVWAP session and policy versions. No DOM or storage access here.
function createB2AnalysisCoordinator(deps) {
  if (!deps || typeof deps !== 'object') throw new TypeError('B2 dependencies required');
  const { B2CausalSwingEngine, StageBMultiScaleSwings, B2BSwingSequenceEngine, B2HTrendlineEngine, B2CSwingStructureEngine, B2DSupportResistanceEngine, B2EBreakoutRetestEngine, B2DZoneContextEngine, StageBZoneRelevance, StageBLevelHeatmap, StageBAnchoredVwap, B2EBreakoutQualityEngine, MarketRegimeEngine, MarketImpulseEventEngine, B2GChartProjectionEngine, B7ExplainableSetupEngine, ShadowDecisionEngine, EntryReadinessEngine, CausalEvidencePipeline, TechnicalVisionEngine, B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B2D_ZONE_CONTEXT_POLICY, B1_QUALITY_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_REGIME_POLICY, MARKET_IMPULSE_POLICY, B2_POLICY_G, B7_POLICY, B1_FINALITY_SAFETY_LAG_MS, medianB2, avwapChartSession } = deps;
  const engines = [B2CausalSwingEngine, StageBMultiScaleSwings, B2BSwingSequenceEngine, B2HTrendlineEngine, B2CSwingStructureEngine, B2DSupportResistanceEngine, B2EBreakoutRetestEngine, B2DZoneContextEngine, StageBZoneRelevance, StageBLevelHeatmap, StageBAnchoredVwap, B2EBreakoutQualityEngine, MarketRegimeEngine, MarketImpulseEventEngine, B2GChartProjectionEngine, B7ExplainableSetupEngine, ShadowDecisionEngine, EntryReadinessEngine, CausalEvidencePipeline, TechnicalVisionEngine];
  const policies = [B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B2D_ZONE_CONTEXT_POLICY, B1_QUALITY_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_REGIME_POLICY, MARKET_IMPULSE_POLICY, B2_POLICY_G, B7_POLICY];
  if (engines.some(e => !e || typeof e.analyze !== 'function') ||
      policies.some(p => !p || typeof p !== 'object') ||
      !Number.isFinite(B1_FINALITY_SAFETY_LAG_MS) ||
      typeof medianB2 !== 'function' || !avwapChartSession ||
      typeof avwapChartSession.update !== 'function') throw new TypeError('B2 dependencies incomplete');
// @ca-compat-body:start
    function runB2Analysis(dataset) {
      const snapshot = dataset && dataset.canonicalSnapshot;
      const quality = dataset && dataset.qualityReport;
      const timeframe = dataset && ({ '15': '15m', '60': '1h', '240': '4h', D: '1d' })[dataset.interval];
      const asOf = snapshot && snapshot.analysis_as_of_ms;
      const blocked = (stage, result) => ({
        status: 'BLOCKED',
        stage,
        reasons: result && result.admission && Array.isArray(result.admission.reasons)
          ? result.admission.reasons.map(r => r.code || r.message || 'UNKNOWN').slice(0, 4)
          : ['B2_STAGE_BLOCKED']
      });
      if (!snapshot || !quality || !timeframe || quality.status !== 'VALID') {
        return { status: 'BLOCKED', stage: 'B1', reasons: [quality && quality.status ? 'B1_' + quality.status : 'B1_SNAPSHOT_OR_REPORT_MISSING'] };
      }
      const a = B2CausalSwingEngine.analyze({
        snapshot, quality_report: quality, timeframe, analysis_as_of_ms: asOf, policy: B2_POLICY_A
      });
      if (a.status !== 'VALID') return blocked('B2-A', a);
      let multiScaleSwings;
      try{multiScaleSwings=StageBMultiScaleSwings.analyze({snapshot,quality_report:quality,timeframe,analysis_as_of_ms:asOf,policy:B2_POLICY_A},B2CausalSwingEngine.analyze);}
      catch(error){multiScaleSwings={status:'BLOCKED',reason:'MULTISCALE_RUNTIME',pivots:[]};}
      const b = B2BSwingSequenceEngine.analyze({ b2a_result: a, policy: B2_POLICY_B });
      if (b.status !== 'VALID') return blocked('B2-B', b);
      // B2-H is read-only chart evidence. A failure here must not gate B2-C…G, B7 or LONG/SHORT/WAIT.
      const B2_POLICY_H = {
        version: 'b2h-chart-policy-v1.1.0',
        b1_contract_version: snapshot.contract_version,
        b1_validator_version: quality.validator_version,
        b1_quality_policy_version: quality.policy_version,
        b2a_engine_version: a.engine_version,
        b2a_policy_version: a.policy_version,
        b2b_engine_version: b.engine_version,
        b2b_policy_version: b.policy_version,
        atr_period: 14,
        max_pivots_per_side: 16,
        max_anchor_age_bars: 160,
        min_anchor_separation_bars: 5,
        max_active_lines_per_side: 4,
        min_touch_episode_bars: 3,
        min_inter_anchor_touch_episodes: 1,
        max_line_lifetime_bars: 200,
        max_slope_atr_per_bar: 0.10,
        touch_tolerance_atr: 0.35,
        break_buffer_atr: 0.25,
        near_line_atr: 0.75,
        finality_safety_lag_ms: B1_FINALITY_SAFETY_LAG_MS
      };
      let h;
      try {
        h = B2HTrendlineEngine.analyze({
          policy: B2_POLICY_H, snapshot, quality_report: quality,
          b2a_result: a, b2b_result: b, timeframe, analysis_as_of_ms: asOf
        });
      } catch (error) {
        h = { status: 'BLOCKED', stage: 'B2-H',
          admission: { status: 'BLOCKED', reasons: [{ code: 'B2H_RUNTIME_ERROR', detail: error && error.message || 'Unknown error' }] },
          lines: [], diagnostics: { candidate_count: 0, selected_line_count: 0 } };
      }
      const c = B2CSwingStructureEngine.analyze({
        policy: B2_POLICY_C, snapshot, quality_report: quality,
        b2a_result: a, b2b_result: b, analysis_as_of_ms: asOf, timeframe
      });
      if (c.status !== 'VALID') return blocked('B2-C', c);

      const closes = (snapshot.candles_by_timeframe[timeframe] || []).map(row => row.close);
      const priceScale = medianB2(closes);
      if (!(priceScale > 0)) return { status: 'BLOCKED', stage: 'B2-D', reasons: ['B2_PRICE_SCALE_INVALID'] };
      // Exploratory display thresholds only. They are not calibrated trading parameters.
      const zonePolicy = {
        version: 'b2d-absolute-span-v1',
        instrument_symbol: snapshot.canonical_symbol,
        timeframe,
        cluster_method: 'MAX_TOTAL_SPAN_V1',
        max_cluster_span_price: priceScale * 0.001,
        min_independent_touches: 2
      };
      const d = B2DSupportResistanceEngine.analyze({
        policy: B2_POLICY_D, zone_policy: zonePolicy, snapshot, quality_report: quality,
        b2c_result: c, analysis_as_of_ms: asOf, timeframe
      });
      if (d.status !== 'VALID') return blocked('B2-D', d);

      const retestPolicy = {
        version: 'retest-policy-v1',
        touch_method: 'RANGE_INTERSECTION_V1',
        touch_tolerance_price: priceScale * 0.0005,
        success_buffer_price: priceScale * 0.0005,
        failure_buffer_price: priceScale * 0.0005,
        retest_window_bars: 20,
        confirmation_window_bars: 3
      };
      const policyE = {
        ...B2_POLICY_E,
        b2d_zone_policy_version: zonePolicy.version,
        retest_policy: retestPolicy
      };
      const e = B2EBreakoutRetestEngine.analyze({
        policy: policyE, snapshot, quality_report: quality, b2c_result: c,
        b2d_result: d, analysis_as_of_ms: asOf, timeframe
      });
      if (e.status !== 'VALID') return blocked('B2-E', e);


      const zoneContext = B2DZoneContextEngine.analyze({
        policy: B2D_ZONE_CONTEXT_POLICY, snapshot, quality_report: quality,
        b2d_result: d, analysis_as_of_ms: asOf, timeframe,
        finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms
      });
      let zoneRelevance;
      try{zoneRelevance=StageBZoneRelevance.analyze(zoneContext,snapshot,B1_QUALITY_POLICY.finality_safety_lag_ms);}
      catch(error){zoneRelevance={status:'BLOCKED',reason:'ZONE_RELEVANCE_RUNTIME',selected:[]};}
      let levelHeatmap;
      try{levelHeatmap=StageBLevelHeatmap.analyze(snapshot,a,zoneContext,B1_QUALITY_POLICY.finality_safety_lag_ms);}
      catch(error){levelHeatmap={status:'BLOCKED',reason:'HEATMAP_RUNTIME',bins:[]};}
      let anchoredVwap;
      try{anchoredVwap=StageBAnchoredVwap.analyze(snapshot,quality,multiScaleSwings,c,B1_QUALITY_POLICY.finality_safety_lag_ms);}
      catch(error){anchoredVwap={status:'BLOCKED',reason:'AVWAP_RUNTIME',anchors:[],excluded:[]};}
      const breakoutQuality = B2EBreakoutQualityEngine.analyze({
        policy: B2E_BREAKOUT_QUALITY_POLICY, snapshot, quality_report: quality,
        b2e_result: e, analysis_as_of_ms: asOf, timeframe
      });
      const regime = MarketRegimeEngine.analyze({
        policy: MARKET_REGIME_POLICY, snapshot, quality_report: quality,
        structure_result: c, analysis_as_of_ms: asOf, timeframe
      });
      const impulse = MarketImpulseEventEngine.analyze({
        policy: MARKET_IMPULSE_POLICY, snapshot, quality_report: quality,
        b2e_result: e, zone_context_result: zoneContext.status === 'VALID' ? zoneContext : null,
        analysis_as_of_ms: asOf, timeframe
      });

      const projection = B2GChartProjectionEngine.analyze({
        policy: B2_POLICY_G, chart_timeframe: timeframe, snapshot, quality_report: quality,
        b2a_result: a, b2c_result: c, b2d_result: d, b2e_result: e,
        b2f_result: null
      });
      if (projection.status !== 'VALID') return blocked('B2-G', projection);
      let setups;
      try {
        setups = B7ExplainableSetupEngine.analyze({
          policy: B7_POLICY, snapshot, quality_report: quality, timeframe,
          analysis_as_of_ms: asOf,
          b2a_result: a, b2b_result: b, b2c_result: c, b2d_result: d, b2e_result: e
        });
      } catch (error) {
        setups = {
          status: 'BLOCKED',
          snapshot_id: snapshot.snapshot_id,
          symbol: snapshot.canonical_symbol,
          timeframe,
          analysis_as_of_ms: asOf,
          admission: { status: 'BLOCKED', reasons: [{ code: 'B7_RUNTIME_ERROR', detail: error && error.message ? error.message : 'Unknown error' }] },
          setup_candidates: [], diagnostics: { candidate_count: 0, confirmed_count: 0, pending_count: 0 }
        };
      }
      const shadowDecision = ShadowDecisionEngine.analyze({
        snapshot_id: snapshot.snapshot_id, symbol: snapshot.canonical_symbol, timeframe,
        analysis_as_of_ms: asOf, setups, regime, impulse,
        breakout_quality: breakoutQuality, zone_context: zoneContext
      });
      const entryReadiness = setups && setups.status === 'VALID' &&
        shadowDecision && shadowDecision.status === 'VALID'
        ? EntryReadinessEngine.analyze({
            snapshot,
            setups,
            shadow_decision: shadowDecision,
            zone_context: zoneContext && zoneContext.status === 'VALID' ? zoneContext : null,
            analysis_as_of_ms: asOf,
            timeframe
          })
        : null;
      const causalEvidence = CausalEvidencePipeline.analyze({
        snapshot,
        quality_report: quality,
        timeframe,
        analysis_as_of_ms: asOf,
        engine_results: {
          structure: c,
          zones: zoneContext,
          breakout_quality: breakoutQuality,
          regime,
          impulse,
          setups,
          shadow_decision: shadowDecision,
          entry_readiness: entryReadiness
        }
      });
      // Research-only composition: never feeds or replaces BasicAnalyticsEngine.
      const technicalVision = TechnicalVisionEngine.analyze({
        snapshot_id: snapshot.snapshot_id,
        symbol: snapshot.canonical_symbol,
        timeframe,
        analysis_as_of_ms: asOf,
        structure: c,
        regime,
        impulse,
        setups,
        shadow_decision: shadowDecision,
        zone_context: zoneContext && zoneContext.status === 'VALID' ? zoneContext : null,
        breakout_quality: breakoutQuality,
        trendlines: h
      });
      let avwap;
      try {
        avwap = avwapChartSession.update({snapshot, quality_report:quality, timeframe, structure:c, zone_lifecycles:e});
      } catch(error) {
        avwap = {status:'BLOCKED',reason:'AVWAP_RUNTIME_ERROR: '+String(error && error.message || error)};
      }
      return {
        avwap,
        // R2 is diagnostic-only: its rejection must never gate the valid B2 analysis or chart.
        status: 'VALID',
        stage: null,
        reasons: [],
        timeframe, asOf, b2a: a, b2b: b, b2c: c, b2d: d, b2e: e, trendlines: h,
        projection, setups, regime, zoneContext, breakoutQuality, impulse, zoneRelevance, multiScaleSwings, levelHeatmap, anchoredVwap, shadowDecision,
        entryReadiness, causalEvidence, technicalVision,
        thresholds: { zone_span_pct: 0.1, retest_tolerance_pct: 0.05 }
      };
    }


    // =========================================================================
// @ca-compat-body:end
  return runB2Analysis;
}
module.exports = { createB2AnalysisCoordinator };
