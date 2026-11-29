# R3 — same-snapshot Market Regime comparison findings

Date: 2026-11-29  
PR: #103  
Analytical workflow: [46274779844](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46274779844) — SUCCESS.  
Browser/data workflow: [46274779874](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46274779874) — SUCCESS.

## Scope and validation

The actual B2A -> B2B -> B2C -> MarketRegimeEngine v1 pipeline was run on the same snapshots as the frozen production baseline:
- BTCUSDT and ETHUSDT, 1H/4H/1D.
- 9,250 closed-candle snapshots.
- 399 trailing closed candles per snapshot, matching the main chart's 400 raw-row request after forming-candle exclusion.
- Same 500 ms finality cutoff and same snapshot identity.
- Six source series passed OHLCV integrity checks.
- Prefix/future-mutation checks: 18/18.
- Prediction-only files were sealed before future labels; SHA-256 and report checks passed.
- R3 baseline outcomes matched the R2 frozen-baseline report exactly for all six series and all reported horizons.

The B2-A…G tests and Chromium/mobile integration also passed. The B1 browser/data suite passed its local checks, but live Bybit was explicitly skipped because both REST hosts returned HTTP 403 from the GitHub runner. This is not a live Bybit connectivity pass.

## Direction agreement and decision coverage

Across all 9,250 snapshots:

| Group | Snapshot count |
|---|---:|
| Both engines directional, same direction (CONFIRMED) | 1,455 |
| Market Regime directional, baseline WAIT (REGIME_ONLY) | 2,167 |
| Baseline directional, Market Regime WAIT (BASELINE_ONLY) | 938 |
| Opposite directional calls (CONFLICT) | 0 |
| Both WAIT | 4,690 |

When both engines were directional, they agreed in 1,455/1,455 cases (100%), with zero opposite-direction conflicts.

Market Regime produced 3,622 directional appearances versus 2,393 from the production baseline. It added 2,167 directional snapshots where the baseline waited, while withholding direction in 938 snapshots where the baseline was directional.

This is a directional-consistency result, not a predictive-quality result. It shows the regime engine is not contradicting the baseline when both speak; it does not show that the extra regime-only calls are better.

## Conditional episode outcomes

The replay separates calls into CONFIRMED, REGIME_ONLY and BASELINE_ONLY groups. Each group is evaluated independently after collapsing contiguous same-direction appearances into episodes.

| Group | Episodes | 5-bar positive rate | 10-bar positive rate | 20-bar positive rate |
|---|---:|---:|---:|---:|
| CONFIRMED | 625 | 53.6% | 49.4% | 52.3% |
| REGIME_ONLY | 715 | 47.4% | 47.0% | 48.7% |
| BASELINE_ONLY | 544 | 50.9% | 48.9% | 49.8% |

These rates are close to coin-flip territory and change across horizons. The additional REGIME_ONLY group is weaker than CONFIRMED at all three episode horizons in this sample. That is a useful diagnostic, not enough to conclude that the regime engine improves trading outcomes.

## Non-overlapping episode check

A greedy chronological subset removes shared forward windows within each group.

| Group | 5-bar n / positive rate | 10-bar n / positive rate | 20-bar n / positive rate |
|---|---:|---:|---:|
| CONFIRMED | 442 / 53.6% | 330 / 50.3% | 243 / 51.9% |
| REGIME_ONLY | 475 / 50.9% | 355 / 47.6% | 244 / 53.7% |
| BASELINE_ONLY | 393 / 49.6% | 307 / 48.5% | 225 / 47.6% |

The non-overlapping results do not produce a stable winner. REGIME_ONLY remains weak at 10 bars; its 20-bar positive rate rises, but the per-series median returns remain mixed and the 1D sample is small.

## Regime and structure distribution

Market Regime labels across all snapshots:
- TRANSITION: 5,628
- UPTREND: 1,595
- DOWNTREND: 1,533
- IMPULSE: 494
- RANGE: 0
- UNKNOWN: 0

B2C structure states:
- UP: 4,716
- DOWN: 4,534
- UNESTABLISHED: 0

The absence of RANGE and UNESTABLISHED across all six series is a specific issue to investigate. The Market Regime engine's range branch may be unreachable under the current B2C state output or this policy configuration. Do not assume the app recognizes consolidation/range regimes correctly until this is tested.

## Interpretation

1. Market Regime and the production baseline are directionally compatible: zero opposite calls in this sample.
2. Market Regime expands directional coverage, but its additional REGIME_ONLY episodes have weaker positive rates than CONFIRMED episodes at 5/10/20 bars.
3. BASELINE_ONLY outcomes are also mixed. There is no consistent evidence that one engine should replace the other.
4. Neither the aggregate rates nor the per-series results establish a trading edge. No fees, spread, slippage, funding, fills, leverage, sizing, liquidation, drawdown or expectancy are included.
5. The missing RANGE/UNESTABLISHED states need a targeted structural audit before any regime policy tuning.
6. The archive ends 2025-12-05, overlaps prior research and is not an independent blind holdout or a current 2026 regime test.

## Next gate

- Audit why B2C returns only UP/DOWN and why Market Regime never emits RANGE on these snapshots.
- Re-test the regime policy on a genuinely untouched later dataset after the range-state behavior is corrected or explicitly accepted.
- Keep all regime-derived decisions research-only until the conditional outcomes survive a blind holdout and realistic trade-path cost model.

No production decision rule was changed by this replay. No profitability claim is made.
