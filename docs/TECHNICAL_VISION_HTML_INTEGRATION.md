# Technical Vision HTML integration

**Status: implemented on PR #86 branch.**

## Integration

- Embedded the tested `TechnicalVisionEngine` module in `CryptoAnalyst_StageA_S6_updated.html`.
- `runB2Analysis(dataset)` builds the Technical Vision input from the same B1 snapshot, symbol, timeframe and `analysis_as_of_ms` used by B2/B7/Shadow.
- The module receives B2-C structure, regime, impulse, B7 setups, Shadow decisions, valid zone context, breakout quality and B2-H line evidence.
- The result is attached to the existing B2 analysis object as `technicalVision`.
- Added the `Техническое зрение` card, reset behavior and renderer. The panel reports decision, selected `setup_id`, matching Shadow state, scores, invalidation and uncertainty.
- The module is exposed through the existing test hook for browser diagnostics.

## Isolation guarantees

- `decision_authority: RESEARCH_ONLY`.
- `BasicAnalyticsEngine` remains unchanged and does not read the Technical Vision result.
- Technical Vision cannot alter the production LONG/SHORT/WAIT decision or auto-execute orders.
- If the module blocks or lacks a valid scenario, the panel shows WAIT/BLOCKED without gating the chart or existing analytics.
- The panel is synchronized with the B2 render lifecycle, including the browser test path.

## Verification

- Technical Vision engine unit tests: 18/18 PASS.
- HTML integration tests: 5/5 PASS, including inline JavaScript syntax parsing and a static isolation check.
- Analytical Engine Integration Candidate: PASS.
- R2 Causal Evidence Pipeline: PASS.
- R2 Browser and Mobile Integration: PASS on PR head `8daa090557e7ac686b29a8e16904f03c80b0da61`. Chromium confirms the Technical Vision card remains in the Structure tab, displays `VALID · WAIT` and `RESEARCH_ONLY`, and produces no page errors.

## Historical validation

The Technical Vision replay now runs on every closed candle for BTC/ETH 1H/4H/1D and includes B2-H line evidence. It uses only information available at the snapshot cutoff. Its outcomes are descriptive research labels, not a fee/slippage-adjusted strategy backtest. A preliminary full replay completed on 7,530 closed-candle snapshots: 7,526 WAIT, 3 SHORT, 1 LONG. All four directional outputs appeared on BTCUSDT 4H; ETH and BTC 1H/1D produced no LONG/SHORT. The four outcomes are too few to support an accuracy claim. The exact latest PR-head replay is still running. No fees, slippage, funding, latency or executable fills are modeled; that belongs to the later blind strategy backtest.
