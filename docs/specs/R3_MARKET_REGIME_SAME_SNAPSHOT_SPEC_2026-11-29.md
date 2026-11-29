# R3 — same-snapshot Market Regime comparison

Date: 2026-11-29  
Status: implemented and validated in draft PR #104; R1/R2/R3 CI passed. Manual RANGE label review and independent later-data holdout remain pending.

## Objective

Compare the frozen production BasicAnalyticsEngine direction with the actual B2A -> B2B -> B2C -> MarketRegimeEngine pipeline on the exact same historical snapshots. This is a research comparison, not production wiring.

## Snapshot contract

- Same pinned Bybit USDT-M archive as R2.
- BTCUSDT and ETHUSDT on 1H, 4H and 1D.
- Same 400 raw-row request / 399 closed-candle analysis window as the main chart.
- Same closed-candle cutoff and 500 ms finality safety lag.
- Same snapshot identity and quality report are passed through B2A, B2B, B2C and Market Regime.
- The frozen production baseline is reconstructed by the R2 helper on that same cutoff.

## Regime pipeline

1. B2A causal pivots.
2. B2B swing sequence.
3. B2C market-structure state.
4. MarketRegimeEngine v1 legacy policy consumes the admitted B2C structure result.
5. The same MarketRegimeEngine implementation is also evaluated with the explicit `LOCAL_CONSOLIDATION_V2` policy variant:
   - version: `market-regime-policy-v2-local-consolidation`
   - `range_max_ema50_slope_atr = 0.30`
   - `range_max_fast_mid_spread_atr = 0.50`
   - local mode allows RANGE classification while UP/DOWN remains as macro structure context.

Market Regime bias maps to a comparison decision only:
- BULLISH -> LONG
- BEARISH -> SHORT
- NEUTRAL or NONE -> WAIT

No output is connected to production decision authority or execution.

## Conditional groups

Every snapshot is assigned to exactly one group:
- CONFIRMED: both engines directional and same direction.
- REGIME_ONLY: production baseline WAIT, Market Regime directional.
- BASELINE_ONLY: production baseline directional, Market Regime WAIT.
- CONFLICT: both directional but opposite directions.
- BOTH_WAIT: both engines WAIT.

The groups partition all snapshots. CONFIRMED + REGIME_ONLY + CONFLICT equals Market Regime directional appearances; CONFIRMED + BASELINE_ONLY + CONFLICT equals production directional appearances.

For each group, the replay reports signal appearances, contiguous same-direction episodes, 5/10/20-bar outcomes and non-overlapping episode subsets. The baseline metrics in R3 must exactly match the R2 per-series baseline metrics.

## Causal checks

- Prediction-only payloads contain snapshot identity, cutoff, close and ATR at the decision time, but no forward outcome labels.
- Prediction files are SHA-256 sealed before future labels are joined.
- Prefix checks compare the full series with the truncated prefix at the same cutoff.
- Future-mutation checks alter the next candle and verify the current snapshot decisions and decision-time inputs remain unchanged.
- Report validation checks exact snapshot/decision partitions for both policy variants and baseline metric parity with R2.
- A deterministic fixture verifies that the legacy policy returns TRANSITION for a compressed range with UP macro structure, while LOCAL_CONSOLIDATION_V2 returns RANGE and preserves the UP context.

## Limitations

The archive ends 2025-12-05 and overlaps prior project research. This is not a current 2026 regime holdout or an independent blind test. Close returns and MFE/MAE are descriptive; no fees, spread, slippage, funding, latency, fills, leverage, sizing, liquidation, drawdown or expectancy are modeled. No profitability claim is made.
