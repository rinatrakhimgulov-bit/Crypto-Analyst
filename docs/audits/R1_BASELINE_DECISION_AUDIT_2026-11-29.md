# R1 — production baseline decision audit

Date: 2026-11-29  
Status: implementation and exact-head CI validation complete; draft PR #92, not merged.

## Purpose

Freeze and make reconstructable the current production `BasicAnalyticsEngine` before any attempt to replace or broaden its LONG/SHORT/WAIT policy. This stage is diagnostic only. It does not claim that the baseline has predictive edge.

## Confirmed production rule

After the B1 quality gate passes and the required indicators are available:

- LONG: last closed price above EMA20, EMA20 rising versus the prior closed candle, EMA20 above EMA50, and last closed-candle volume ratio greater than or equal to 1.0 versus the preceding available volume baseline.
- SHORT: the symmetric bearish conditions.
- WAIT: any missing required input or any failed direction/volume condition.

EMA200, ATR14, local swing levels, B2 structure, regime, impulse, B7 setup, Shadow and Entry Readiness are not inputs to this baseline direction rule. EMA200, ATR14 and local extrema are calculated/displayed, but that is not the same as using them to decide direction.

The existing rule was not changed in this PR.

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

## Exact-head verification

PR #92 head: `7e287b8fc5b3ca3a56d18315150c61771c3ab96c`.

- Basic Decision Audit workflow #7: SUCCESS. Ten contract fixtures passed; source/embedded parity, production-rule invariants and inline-script syntax checks passed.
- The integration suite executes the actual extracted production `BasicAnalyticsEngine` in an isolated VM and checks four fixtures: LONG, SHORT, low-volume WAIT and flat/range WAIT. All four reconstructed decisions matched the actual production engine.
- B1 candidate browser/data workflow #577: SUCCESS. Stage A 50/50, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; browser test had zero page errors.
- B2 application integration workflow #623: SUCCESS. B2-A through B2-G deterministic suites and Chromium/mobile integration passed. The fixture produced 33 pivots, 65 structure events, 2 zones and 2 retest lifecycles; MTF remained null by design. At a 390px viewport there was no horizontal overflow and there were zero page errors.
- Live Bybit verification was not successful: the runner's browser fetch failed and both `api.bybit.com` and `api.bytick.com` returned HTTP 403. The workflow explicitly marked live Bybit as `SKIPPED_PROVIDER_BLOCKED`. This is an environment/provider restriction, not a live-data pass.

## Limitations

- No historical baseline replay has yet been run as part of R1.
- No trade PnL, fees, spread, slippage, funding, fills, leverage, sizing, liquidation, drawdown or expectancy is measured here.
- The diagnostic only reconstructs the existing rule; it does not improve the rule.
- The 2025 directional holdout and 2026 Technical Vision/recent replay windows have already been opened in prior research. They must be treated as development data, not advertised as untouched blind holdout for a new policy.

## Next gate: R2 baseline historical replay

Run the frozen production baseline over the available BTC/ETH historical series, recording:

1. LONG / SHORT / WAIT distribution by asset and timeframe;
2. machine-readable WAIT reason frequencies;
3. raw signal appearances and deduplicated non-overlapping signal episodes;
4. forward close returns, positive rates, medians and MAE/MFE at fixed 5/10/20-bar horizons;
5. comparison with transparent EMA50, EMA200, majority and regime-only baselines;
6. exact data provenance and prefix invariance.

This replay is diagnostic/development evidence only. A future untouched period must be reserved before any new policy is tuned or promoted.

## Promotion rule

Keep PR #92 draft and unmerged pending review. Do not alter production LONG/SHORT/WAIT, deploy, or connect research outputs to execution based on R1 alone.
