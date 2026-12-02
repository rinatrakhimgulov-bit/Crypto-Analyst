import { B1DataContract } from '../../data/b1-data-contract.mjs';
import { B1QualityValidator, B1_QUALITY_POLICY } from '../../data/b1-quality-validator.mjs';
import B2CausalSwingEngine from '../../analysis/b2-causal-swing-engine.mjs';
import B2BSwingSequenceEngine from '../../analysis/b2b-swing-sequence-engine.mjs';
import B2CSwingStructureEngine from '../../analysis/b2c-swing-structure-engine.mjs';
import B2DSupportResistanceEngine from '../../analysis/b2d-support-resistance-engine.mjs';
import B2EBreakoutRetestEngine from '../../analysis/b2e-breakout-retest-engine.mjs';


    const B2_POLICY_A = Object.freeze({
      version: 'b2a-causal-swing-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      left_strength: 2,
      right_strength: 2,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      price_equality_policy: 'EXACT_PRICE_V1'
    });
    const B2_POLICY_B = Object.freeze({
      version: 'b2b-swing-sequence-v3',
      same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
      b2a_engine_version: '2.0.0-b2a',
      b2a_policy_version: 'b2a-causal-swing-v1',
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      price_equality_policy: 'EXACT_PRICE_V1'
    });
    const B2_POLICY_C = Object.freeze({
      version: 'b2c-state-v2',
      b2b_engine_version: '2.2.0-b2b',
      b2b_policy_version: 'b2b-swing-sequence-v3',
      b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
      b2a_engine_version: '2.0.0-b2a',
      b2a_policy_version: 'b2a-causal-swing-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      price_equality_policy: 'EXACT_PRICE_V1',
      break_buffer_policy: 'ZERO_BUFFER_V1'
    });
    const B2_POLICY_D = Object.freeze({
      version: 'b2d-zone-engine-v2',
      b2c_engine_version: '2.1.0-b2c',
      b2c_policy_version: 'b2c-state-v2',
      b2b_engine_version: '2.2.0-b2b',
      b2b_policy_version: 'b2b-swing-sequence-v3',
      b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
      b2a_engine_version: '2.0.0-b2a',
      b2a_policy_version: 'b2a-causal-swing-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      price_equality_policy: 'EXACT_PRICE_V1'
    });
    const B2_POLICY_E = Object.freeze({
      version: 'b2e-retest-engine-v1',
      b2b_engine_version: '2.2.0-b2b',
      b2b_policy_version: 'b2b-swing-sequence-v3',
      b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
      b2c_engine_version: '2.1.0-b2c',
      b2c_policy_version: 'b2c-state-v2',
      b2d_engine_version: '2.1.0-b2d',
      b2d_policy_version: 'b2d-zone-engine-v2',
      b2d_zone_policy_version: 'b2d-absolute-span-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      price_equality_policy: 'EXACT_PRICE_V1'
    });
    const B7_POLICY = Object.freeze({
      version: 'b7-explainable-setups-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      b2a_engine_version: B2CausalSwingEngine.ENGINE_VERSION,
      b2a_policy_version: B2_POLICY_A.version,
      b2b_engine_version: B2BSwingSequenceEngine.ENGINE_VERSION,
      b2b_policy_version: B2_POLICY_B.version,
      b2c_engine_version: B2CSwingStructureEngine.ENGINE_VERSION,
      b2c_policy_version: B2_POLICY_C.version,
      b2d_engine_version: B2DSupportResistanceEngine.ENGINE_VERSION,
      b2d_policy_version: B2_POLICY_D.version,
      b2e_engine_version: B2EBreakoutRetestEngine.ENGINE_VERSION,
      b2e_policy_version: B2_POLICY_E.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      max_candidates: 20,
      candle_feature_policy: {
        version: 'b7-candle-features-v1',
        rejection_wick_body_ratio: 2,
        max_rejection_body_range_ratio: 0.45,
        bullish_close_location_min: 0.65,
        bearish_close_location_max: 0.35,
        doji_body_range_max: 0.1,
        volume_lookback: 20,
        correction_lookback_bars: 3
      }
    });

    const B2_POLICY_G = Object.freeze({
      version: 'b2g-chart-projection-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      b2a_engine_version: '2.0.0-b2a',
      b2a_policy_version: 'b2a-causal-swing-v1',
      b2b_engine_version: '2.2.0-b2b',
      b2b_policy_version: 'b2b-swing-sequence-v3',
      b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
      b2c_engine_version: '2.1.0-b2c',
      b2c_policy_version: 'b2c-state-v2',
      b2d_engine_version: '2.1.0-b2d',
      b2d_policy_version: 'b2d-zone-engine-v2',
      b2d_zone_policy_version: 'b2d-absolute-span-v1',
      b2e_engine_version: '2.0.0-b2e',
      b2e_policy_version: 'b2e-retest-engine-v1',
      b2e_retest_policy_version: 'retest-policy-v1',
      b2f_engine_version: '2.0.0-b2f',
      b2f_policy_version: 'b2f-mtf-confluence-v1',
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms
    });

    function medianB2(values) {
      const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
      return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    }



    const MARKET_REGIME_POLICY = Object.freeze({
      version: 'market-regime-policy-v1',
      ema_fast_period: 20, ema_mid_period: 50, ema_slow_period: 200,
      atr_period: 14, slope_lookback: 10, range_lookback: 20, impulse_lookback: 5,
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      structure_engine_version: B2CSwingStructureEngine.ENGINE_VERSION,
      structure_policy_version: B2_POLICY_C.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      trend_min_ema50_slope_atr: 0.20,
      trend_min_ema200_slope_atr: 0.08,
      trend_min_fast_mid_spread_atr: 0.05,
      trend_min_mid_slow_spread_atr: 0.10,
      range_max_width_atr: 5.0,
      range_max_ema50_slope_atr: 0.12,
      range_max_mid_slow_spread_atr: 0.60,
      impulse_min_move_atr: 2.5,
      impulse_min_range_expansion: 1.25
    });
    const B2D_ZONE_CONTEXT_POLICY = Object.freeze({
      version: 'b2d-zone-context-v1',
      b2d_engine_version: B2DSupportResistanceEngine.ENGINE_VERSION,
      b2d_policy_version: B2_POLICY_D.version,
      b2d_zone_policy_version: 'b2d-absolute-span-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      atr_period: 14,
      freshness_recent_bars: 10,
      freshness_aging_bars: 20,
      max_active_distance_atr: 5
    });
    const B2E_BREAKOUT_QUALITY_POLICY = Object.freeze({
      version: 'b2e-breakout-quality-v1',
      b2e_engine_version: B2EBreakoutRetestEngine.ENGINE_VERSION,
      b2e_policy_version: B2_POLICY_E.version,
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      atr_period: 14,
      volume_lookback: 20,
      volume_field: 'volume_base',
      volume_expansion_min_ratio: 1.5,
      range_expansion_min_atr: 1.2,
      directional_body_min_ratio: 0.5,
      close_location_min: 0.7
    });
    const MARKET_IMPULSE_POLICY = Object.freeze({
      version: 'market-impulse-event-v1',
      b1_contract_version: B1DataContract.VERSION,
      b1_validator_version: B1QualityValidator.VERSION,
      b1_quality_policy_version: B1_QUALITY_POLICY.version,
      b2e_policy_version: B2_POLICY_E.version,
      zone_context_policy_version: B2D_ZONE_CONTEXT_POLICY.version,
      finality_safety_lag_ms: B1_QUALITY_POLICY.finality_safety_lag_ms,
      atr_period: 14,
      window_bars: 3,
      volume_lookback: 20,
      volume_field: 'volume_base',
      impulse_displacement_atr: 1.2,
      selloff_displacement_atr: 2.0,
      range_expansion_min_atr: 1.2,
      volume_expansion_min_ratio: 1.5,
      directional_pressure_min: 0.67,
      close_location_max: 0.35,
      context_lookback_bars: 10
    });


    // BEGIN EMBEDDED ENTRY READINESS ENGINE
    
export { B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B7_POLICY, B2_POLICY_G, medianB2, MARKET_REGIME_POLICY, B2D_ZONE_CONTEXT_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_IMPULSE_POLICY };
