# R2 — frozen production baseline causal replay findings

Date: 2026-11-29  
PR: #96  
Workflow: Basic Baseline Causal Historical Replay, run 46273237499  
Status: corrected rolling-window replay, report validation and artifact upload SUCCESS.

## Executive result

The current production baseline produces directional calls, but this replay does not show a stable directional advantage across assets, timeframes and horizons.

Across six BTC/ETH series:
- 9,250 closed-candle prediction snapshots.
- 1,202 LONG, 1,191 SHORT and 6,857 WAIT decisions.
- 2,393 directional signal appearances grouped into 1,080 contiguous same-direction episodes (576 LONG, 504 SHORT).
- All six datasets had zero invalid rows, duplicates, gaps and off-grid timestamps.
- Prefix invariance passed 18/18 checks (three checkpoints per series).
- Prediction-only files were sealed before future labels were joined and verified by SHA-256.

The replay now matches the main chart's expected rolling analysis window: 400 raw Bybit kline rows requested, with the forming candle excluded, leaving 399 closed candles for indicator and volume calculations. A regression test changes a candle older than that rolling window and verifies that the current prediction does not change.

This is not a profitability test and not an independent blind holdout.

## Production baseline outcomes

Episode-level results are more relevant than raw appearances because contiguous same-direction candle-by-candle calls are not independent observations.

| Horizon | Episode n | Positive close-return rate | Median directional return |
|---|---:|---:|---:|
| 5 bars | 1,080 | 51.02% | +0.0437 ATR |
| 10 bars | 1,080 | 48.43% | -0.0662 ATR |
| 20 bars | 1,080 | 50.83% | +0.0386 ATR |

Raw signal appearances:
| Horizon | Appearance n | Positive close-return rate | Median directional return |
|---|---:|---:|---:|
| 5 bars | 2,393 | 48.73% | -0.0458 ATR |
| 10 bars | 2,393 | 48.31% | -0.0719 ATR |
| 20 bars | 2,393 | 51.02% | +0.0597 ATR |

Median MFE / MAE across signal appearances:
- 5 bars: 1.0068 / 0.9163 ATR.
- 10 bars: 1.4184 / 1.2585 ATR.
- 20 bars: 2.1478 / 1.7925 ATR.

The small positive episode medians at 5 and 20 bars are not consistent across horizons or series. They do not establish an edge.

## Comparator results

All comparator results below are episode-level close-return labels. These comparators are simple research baselines, not production policies.

| Comparator | Episodes | 5-bar positive / median ATR | 10-bar positive / median ATR | 20-bar positive / median ATR |
|---|---:|---:|---:|---:|
| Production EMA20/EMA50 + volume | 1,080 | 51.02% / +0.0437 | 48.43% / -0.0662 | 50.83% / +0.0386 |
| Same EMA20/EMA50 rule without volume | 700 | 50.29% / +0.0068 | 50.71% / +0.0330 | 50.57% / +0.0587 |
| EMA50 position + slope | 719 | 47.29% / -0.0867 | 49.37% / -0.0415 | 50.21% / +0.0443 |
| EMA200 position + slope | 332 | 47.59% / -0.1016 | 49.40% / -0.0509 | 47.89% / -0.0995 |
| Simple 2-of-3 EMA majority | 603 | 47.60% / -0.0997 | 50.75% / +0.0461 | 49.75% / -0.0181 |

The volume filter increases the number of signal episodes compared with the no-volume EMA20/EMA50 comparator in this sample, but the episode-level outcome differences are small and inconsistent. It is not justified to remove or retune the filter from these results.

The simple majority comparator does not outperform the production baseline consistently. A true Market Regime engine comparison is intentionally not claimed here.

## Non-overlapping episode check

To reduce dependence from overlapping forward windows, a greedy chronological sample keeps only episodes whose forward horizon does not overlap the previous selected episode.

| Series | 5-bar n / positive rate / median ATR | 10-bar n / positive rate / median ATR | 20-bar n / positive rate / median ATR |
|---|---:|---:|---:|
| BTC 1H | 207 / 56.04% / +0.1536 | 152 / 48.03% / -0.1987 | 105 / 51.43% / +0.1908 |
| BTC 4H | 129 / 50.39% / +0.0253 | 85 / 56.47% / +0.2284 | 58 / 48.28% / -0.0184 |
| BTC 1D | 31 / 45.16% / -0.1012 | 22 / 50.00% / +0.2886 | 14 / 50.00% / -0.0243 |
| ETH 1H | 206 / 50.49% / +0.0136 | 154 / 48.70% / -0.0485 | 106 / 47.17% / -0.2001 |
| ETH 4H | 125 / 44.00% / -0.1791 | 82 / 46.34% / -0.0718 | 53 / 35.85% / -0.6559 |
| ETH 1D | 31 / 48.39% / -0.0046 | 23 / 56.52% / +0.1654 | 13 / 53.85% / +0.6722 |

The cross-series picture is mixed. ETH 4H is particularly weak at all three horizons in this non-overlapping subset. BTC 1H is positive at 5 and 20 bars but negative at 10. The daily subsets are small and should not be overinterpreted.

## WAIT reasons

Across all 9,250 snapshots, 6,857 were WAIT. The leading reconstructed primary reason codes were:
- Volume below confirmation threshold: 3,956.
- EMA20 not above EMA50: 1,471.
- EMA20 not below EMA50: 1,430.

These are first/primary reason codes, not a complete multi-label decomposition of every failed condition.

## Data and causal validation

Pinned source: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`. Venue label: Bybit USDT-M perpetual archive. The archive ends 2025-12-05.

| Series | Raw archive coverage | Evaluation snapshots |
|---|---|---:|
| BTC 1H | 2020-03-25 to 2025-12-05 | 2,860 |
| BTC 4H | 2020-03-25 to 2025-12-05 | 1,420 |
| BTC 1D | 2020-03-25 to 2025-12-04 | 345 |
| ETH 1H | 2021-03-15 to 2025-12-05 | 2,860 |
| ETH 4H | 2021-03-15 to 2025-12-05 | 1,420 |
| ETH 1D | 2021-03-15 to 2025-12-04 | 345 |

- Six CSVs passed integrity checks with zero invalid rows, duplicates, gaps or off-grid candles.
- Three prefix comparisons per series passed: 18/18.
- The trailing 399 closed candles are used for every analysis cutoff, matching the main chart's 400 raw-row request after forming-candle exclusion.
- A dedicated regression changed a candle older than the rolling window and confirmed the current prediction was unchanged.
- Prediction-only files were written before labels were joined; report tests verified their SHA-256 seals and that the prediction payload contains no future outcomes.

Evaluation windows are 120 days for 1H, 240 days for 4H and 365 days for 1D, ending at the archive's last available candles.

## Interpretation and next gate

1. The current production baseline is not a demonstrated trading edge. Its aggregate episode-level median return is close to zero and changes sign across horizons.
2. The volume filter does not show a clear, stable improvement over the same EMA rule without volume. It should not be retuned from this dataset alone.
3. No comparator consistently dominates the production baseline across all horizons and series.
4. The data are old and reused by earlier project research. This is development evidence, not blind holdout.
5. The next step is not to weaken thresholds until more LONG/SHORT calls appear. Reserve a genuinely untouched later dataset, freeze candidate rules before opening it, and run a trade-path evaluation with conservative fees, spread, slippage and funding assumptions.
6. Before that holdout, add a same-snapshot comparison against the actual Market Regime engine and verify any production integration candidate against the frozen baseline.

No production decision rule was changed by this replay. No entry, stop, target, leverage or execution simulation is included. No profitability claim is made.
