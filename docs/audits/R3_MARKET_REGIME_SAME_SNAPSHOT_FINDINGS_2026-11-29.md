# R3 — same-snapshot Market Regime comparison findings

Date: 2026-11-29  
PR: #104  
Analytical workflow: [46275502826](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46275440263) — SUCCESS.  
Browser/data workflow: [46275502826](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46275440246) — SUCCESS. The PR #104 browser/data workflow also passed: [46275502833](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46275502833).

## Scope and validation

The actual B2A -> B2B -> B2C -> MarketRegimeEngine pipeline was run on the same snapshots as the frozen production baseline:
- BTCUSDT and ETHUSDT, 1H/4H/1D.
- 9,250 closed-candle snapshots.
- 399 trailing closed candles per snapshot, matching the main chart's 400 raw-row request after forming-candle exclusion.
- Same 500 ms finality cutoff and same snapshot identity.
- Six source series passed OHLCV integrity checks.
- Prefix/future-mutation checks: 18/18.
- Prediction-only files were sealed before future labels; SHA-256 and report checks passed.
- R3 baseline outcomes matched the R2 frozen-baseline report exactly for all six series and all reported horizons.

The B2-A…G tests and Chromium/mobile integration passed in the same consolidated workflow. The B1 browser/data suite [46275502833](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46275502833) passed local checks, but live Bybit was explicitly skipped because both REST hosts returned HTTP 403 from the GitHub runner. This is not a live Bybit connectivity pass.

## Legacy versus local-consolidation policy

Two policies were run through the same MarketRegimeEngine implementation on the exact same snapshots:

1. Legacy `market-regime-policy-v1`, which allows RANGE only when structure is `UNESTABLISHED` or `NOT_PROVIDED`.
2. `market-regime-policy-v2-local-consolidation`, using `LOCAL_CONSOLIDATION_V2`, `range_max_ema50_slope_atr = 0.30` and `range_max_fast_mid_spread_atr = 0.50`. This policy allows a local range to be recognized while retaining UP/DOWN as macro structure context.

Legacy labels:
- TRANSITION: 5,628
- UPTREND: 1,595
- DOWNTREND: 1,533
- IMPULSE: 494
- RANGE: 0

Local-consolidation v2 labels:
- TRANSITION: 4,146
- RANGE: 1,482
- UPTREND: 1,595
- DOWNTREND: 1,533
- IMPULSE: 494

The v2 policy classified 1,482 snapshots (16.0%) as RANGE instead of leaving them in TRANSITION. This establishes that the local-range branch is reachable on historical snapshots; it does not yet prove that each label matches a human-annotated consolidation. Per-series RANGE counts:

| Series | RANGE snapshots |
|---|---:|
| BTC 1H | 395 |
| BTC 4H | 183 |
| BTC 1D | 57 |
| ETH 1H | 540 |
| ETH 4H | 269 |
| ETH 1D | 38 |
| **Total** | **1,482** |

The v2 policy did not change the directional decision distribution:
- LONG: 1,834
- SHORT: 1,788
- WAIT: 5,628

RANGE and TRANSITION both map to NEUTRAL/WAIT in this comparison. Therefore v2 improves regime labeling, not directional signal coverage or profitability. This distinction matters: better classification is useful, but it is not evidence of better entries.

The B2C structure output remained UP in 4,716 snapshots and DOWN in 4,534; no UNESTABLISHED states appeared. This does not block local range detection under v2, because the v2 policy explicitly treats UP/DOWN as macro context rather than forbidding local consolidation.

## Direction agreement and decision coverage

The legacy policy and v2 policy produced the same LONG/SHORT/WAIT decisions on these snapshots. Against the frozen production baseline:

| Group | Snapshot count |
|---|---:|
| Both engines directional, same direction (CONFIRMED) | 1,455 |
| Market Regime directional, baseline WAIT (REGIME_ONLY) | 2,167 |
| Baseline directional, Market Regime WAIT (BASELINE_ONLY) | 938 |
| Opposite directional calls (CONFLICT) | 0 |
| Both WAIT | 4,690 |

When both engines were directional, they agreed in 1,455/1,455 cases (100%), with zero opposite-direction conflicts.

Market Regime produced 3,622 directional appearances versus 2,393 from the production baseline. It added 2,167 directional snapshots where the baseline waited, while withholding direction in 938 snapshots where the baseline was directional.

This is directional consistency, not predictive-quality evidence. It shows the regime engine is not contradicting the baseline when both speak; it does not show that the extra regime-only calls are better.

## Conditional episode outcomes

The replay separates calls into CONFIRMED, REGIME_ONLY and BASELINE_ONLY groups. Each group is evaluated independently after collapsing contiguous same-direction appearances into episodes. Because v1 and v2 map to the same decisions, these outcome groups are identical for both policies.

| Group | Episodes | 5-bar positive rate | 10-bar positive rate | 20-bar positive rate |
|---|---:|---:|---:|---:|
| CONFIRMED | 625 | 53.6% | 49.4% | 52.3% |
| REGIME_ONLY | 715 | 47.4% | 47.0% | 48.7% |
| BASELINE_ONLY | 544 | 50.9% | 48.9% | 49.8% |

Non-overlapping episode subsets:

| Group | 5-bar n / positive rate | 10-bar n / positive rate | 20-bar n / positive rate |
|---|---:|---:|---:|
| CONFIRMED | 442 / 53.6% | 330 / 50.3% | 243 / 51.9% |
| REGIME_ONLY | 475 / 50.9% | 355 / 47.6% | 244 / 53.7% |
| BASELINE_ONLY | 393 / 49.6% | 307 / 48.5% | 225 / 47.6% |

The additional REGIME_ONLY calls are weaker than CONFIRMED at all three episode horizons in this sample. The non-overlapping subset remains mixed. These results do not establish a stable edge for either policy.

## Interpretation

1. The local-consolidation v2 policy makes the RANGE branch reachable with UP/DOWN macro context and emits 1,482 RANGE labels. Their chart-level correctness still needs manual annotation.
2. It does not change LONG/SHORT/WAIT outputs in this dataset. It improves regime description, not directional prediction.
3. When both Market Regime and baseline are directional, they agree; there are no opposing calls.
4. The extra REGIME_ONLY group is weaker than CONFIRMED at the episode level in this sample.
5. The archive ends 2025-12-05, overlaps prior research and is not an independent blind holdout or current 2026 regime test.
6. No fees, spread, slippage, funding, fills, leverage, sizing, liquidation, drawdown or expectancy are included. No profitability claim is made.

## Next gate

- Keep both policies research-only. Do not connect RANGE labels or regime decisions to production LONG/SHORT/WAIT until manually annotated range examples and an untouched later holdout confirm the local consolidation labels.
- Evaluate the RANGE detector against human annotations across trend pullbacks, sideways consolidation, volatility compression and distribution/re-accumulation cases.
- After the label quality is established, test whether range context improves scenario selection and risk handling, not whether it merely changes a regime name.

No production decision rule was changed by this replay. No profitability claim is made.
