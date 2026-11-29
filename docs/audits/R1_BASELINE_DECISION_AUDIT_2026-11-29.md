# R1 — production baseline decision audit

Date: 2026-11-29  
Status: R1/R2/R3 implementation and CI validation PASS; PR #104 remains draft and unmerged.

## Purpose

Freeze and make reconstructable the current production `BasicAnalyticsEngine` before replacing or broadening its LONG/SHORT/WAIT policy. R1 is diagnostic only and makes no claim of predictive edge.

## Confirmed production rule

After the B1 quality gate passes and the required indicators are available:

- LONG: last closed price above EMA20, EMA20 rising versus the prior closed candle, EMA20 above EMA50, and last closed-candle volume ratio greater than or equal to 1.0 versus the preceding available volume baseline.
- SHORT: the symmetric bearish conditions.
- WAIT: any missing required input or any failed direction/volume condition.

EMA200, ATR14, local swing levels, B2 structure, regime, impulse, B7 setup, Shadow and Entry Readiness are not inputs to this baseline direction rule. EMA200, ATR14 and local extrema are calculated/displayed, but that is not the same as using them to decide direction.

The existing production rule was not changed.

## Implemented diagnostic contract

`BasicDecisionAuditEngine` version `1.0.0-basic-decision-audit` is read-only and returns:

- actual decision and independently reconstructed baseline decision;
- MATCH / MISMATCH parity;
- primary and secondary machine-readable reason codes;
- quality-gate state and reason codes;
- exact input values: close, EMA20, prior EMA20, EMA50, EMA200, ATR14, volume ratio, volume-baseline count and threshold;
- snapshot ID, symbol, timeframe and analysis cutoff;
- flags for calculated-but-unused EMA200/local swing levels;
- explicit list of richer context that the production baseline does not consume.

The same source is stored in `src/analysis/basic-decision-audit.js` and embedded byte-identically in `CryptoAnalyst_StageA_S6_updated.html`. The app attaches the result during its existing render path and shows the parity/reason summary beside the current decision explanation.

## R1 exact validation

PR #94 Basic Decision Audit workflow [46273237527](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46273237527): SUCCESS.

- Ten diagnostic contract fixtures passed.
- Standalone/embedded source parity, baseline rule invariants and inline-script syntax checks passed.
- The integration suite extracts and executes the actual production `BasicAnalyticsEngine` in an isolated VM. Four LONG, SHORT, low-volume WAIT and flat/range WAIT fixtures matched the audit reconstruction.
- Production decision logic is byte-identical to the main baseline engine block.

## Adjacent application checks

- B1 candidate browser/data workflow [46273239593](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46273239593): SUCCESS. Stage A 50/50, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20, zero browser page errors. Live Bybit was explicitly `SKIPPED_PROVIDER_BLOCKED`: both `api.bybit.com` and `api.bytick.com` returned HTTP 403 from the GitHub runner. This is not a live-data pass.
- B2 application integration workflow [46273237567](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46273237567): SUCCESS. B2-A through B2-G deterministic suites and Chromium/mobile integration passed. The fixture produced 33 pivots, 65 structure events, 2 zones and 2 retest lifecycles; MTF remained null by design. At a 390px viewport there was no horizontal overflow and there were zero page errors.

## R2 historical replay result

The corrected rolling-window replay completed successfully in workflow [46273237499](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46273237499).

- Main chart raw request: 400 Bybit kline rows; forming candle excluded; 399 expected closed candles used for indicator calculations.
- 9,250 closed-candle prediction snapshots across BTC/ETH 1H/4H/1D.
- Six data series passed integrity checks with zero invalid rows, duplicates, gaps or off-grid candles.
- Prefix invariance: 18/18 checks passed, plus a regression confirming candles older than the rolling 399-candle window do not affect the current prediction.
- Prediction-only files were sealed before future labels were joined and verified by SHA-256.
- Production baseline: 2,393 directional appearances grouped into 1,080 contiguous same-direction episodes. Episode-level positive close-return rates were 51.02%, 48.43% and 50.83% at 5/10/20 bars; median returns were +0.0437, -0.0662 and +0.0386 ATR.
- Results are mixed and near zero. They do not demonstrate a stable edge.

Full per-series non-overlapping outcomes, comparators and limitations: [R2 baseline causal replay findings](R2_BASELINE_CAUSAL_REPLAY_FINDINGS_2026-11-29.md). The earlier full-archive EMA replay was withdrawn and superseded by this rolling-window result.

## R3 same-snapshot Market Regime comparison

The actual B2A -> B2B -> B2C -> MarketRegimeEngine pipeline was evaluated on the same 9,250 snapshots and 399-candle rolling window as R2. Both the legacy policy and the explicit `LOCAL_CONSOLIDATION_V2` policy were tested. The analytical workflow [46275440263](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46275440263) passed, including conditional-group partition checks, nonempty outcomes, baseline metric parity with R2, local-range fixture and prediction seals.

- 1,455 of 1,455 snapshots where both engines were directional had the same direction; zero opposite-direction conflicts.
- Market Regime produced 3,622 directional appearances versus 2,393 baseline appearances.
- The snapshot groups were: 1,455 CONFIRMED, 2,167 REGIME_ONLY, 938 BASELINE_ONLY, 0 CONFLICT and 4,690 BOTH_WAIT.
- Episode positive rates at 5/10/20 bars were 53.6% / 49.4% / 52.3% for CONFIRMED, 47.4% / 47.0% / 48.7% for REGIME_ONLY, and 50.9% / 48.9% / 49.8% for BASELINE_ONLY.
- The additional REGIME_ONLY calls were weaker than CONFIRMED calls at the episode level in this sample. No stable edge was demonstrated.
- Legacy policy emitted no RANGE labels. The local-consolidation v2 policy labeled 1,482 snapshots (16.0%) as RANGE, while preserving the same LONG/SHORT/WAIT decisions. This improves regime labeling, not directional signal coverage or profitability.

Full dual-policy and conditional results: [R3 same-snapshot findings](R3_MARKET_REGIME_SAME_SNAPSHOT_FINDINGS_2026-11-29.md).

## Limitations and next gate

- The archive ends 2025-12-05 and overlaps prior project research. It is not a current 2026 market-regime test or independent blind holdout.
- No fees, spread, slippage, funding, latency, fills, leverage, sizing, liquidation, drawdown or expectancy are measured.
- The EMA comparators are transparent research baselines, not the actual Market Regime engine.
- The audit reconstructs and explains the existing rule; it does not improve the rule.
- The next gate is a same-snapshot comparison with the actual Market Regime engine, followed by a frozen-policy test on genuinely untouched later data and a conservative trade-path evaluation.

## Promotion rule

Keep PR #94 draft and unmerged pending review. Do not alter production LONG/SHORT/WAIT, deploy, or connect research outputs to execution based on R1/R2 alone.
