# R3 Directional Assessment — Historical Replay Audit

Date: 2026-11-29  
Status: **NOT PROMOTABLE — no incremental directional edge demonstrated**  
Branch: `research/r3-directional-assessment-2026-11-29`  
PR: #70 (draft, unmerged)

## Executive result

The R3 engine executed 7,440 causal snapshots across BTCUSDT and ETHUSDT on 1H, 4H and 1D. R2 and R3 returned valid packets for every evaluated snapshot: 0 blocked.

R3 emitted a directional call on 452 / 7,440 snapshots (6.08% coverage):
- UP: 143
- DOWN: 309
- NO_CLEAR_EDGE: 6,988

The directional outcomes were weak or negative:

| Horizon | R3 calls with outcome | Median directional return (ATR) | Positive outcome rate |
|---|---:|---:|---:|
| 5 bars | 452 | -0.146507 | 43.81% |
| 10 bars | 451 | -0.315733 | 43.02% |
| 20 bars | 448 | -0.065821 | 48.66% |

These are future close returns signed by the R3 direction and normalized by ATR measured at the decision cutoff. They are not trading PnL.

## Incremental value versus Market Regime

Of 452 R3 directional calls:
- 428 calls (94.69%) had an available directional Market Regime result.
- R3 agreed with Market Regime on all 428 calls (100% agreement, zero directional conflicts).
- On those exact same timestamps, R3 and the regime-only baseline produced identical directional outcome metrics:

| Horizon | Matched observations | Median return (ATR) | Positive rate |
|---|---:|---:|---:|
| 5 bars | 428 | -0.156938 | 43.22% |
| 10 bars | 427 | -0.276826 | 43.33% |
| 20 bars | 424 | -0.065821 | 48.58% |

This means R3 did not improve the direction when the regime module already had one. It mainly filtered regime calls down to a much smaller subset.

The remaining 24 R3 calls were emitted while Market Regime was neutral. Their outcomes were inconsistent:

| Horizon | Observations | Median return (ATR) | Positive rate |
|---|---:|---:|---:|
| 5 bars | 24 | +0.174143 | 54.17% |
| 10 bars | 24 | -0.619628 | 37.50% |
| 20 bars | 24 | +0.006951 | 50.00% |

The 24 extra calls are far too few to establish useful incremental value.

For context, the regime-only module issued 2,898 / 2,892 / 2,879 calls at horizons 5 / 10 / 20, with positive rates 47.14% / 48.86% / 50.78%. This is a higher-coverage baseline, not a same-coverage comparison; the matched table above is the fair same-timestamp comparison.

## Methodology

- Pinned Bybit USDT-M historical archive: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`.
- Evaluation window: most recent 120 days in that archive, ending 2025-12-05.
- Six series: BTCUSDT and ETHUSDT, each on 1H, 4H and 1D.
- Each decision used a rolling 260-candle closed history, evaluated at one-candle stride.
- Horizons: 5, 10 and 20 future closed candles.
- R2 causal evidence pipeline and R3 Directional Assessment ran at each decision cutoff.
- Future candles were used only for outcome measurement.
- No policy thresholds were optimized or changed during this replay.

## Limitations

1. This archive overlaps earlier PR #60/#62 research windows. It is not an independent holdout.
2. Adjacent rolling snapshots overlap heavily and are not statistically independent.
3. The historical B1 snapshot and quality report are reconstructed using a contract-shaped archive adapter. This does not replay live B1 REST provider validation or real-time provider timestamps.
4. No fills, spread, fees, funding, slippage, leverage, position sizing, drawdown or liquidation are modeled.
5. No calibrated probabilities, confidence intervals or statistical significance claims are produced.
6. The 24 calls outside regime direction are too few for a meaningful conclusion.

## Decision

- Do not promote R3 as a trading signal.
- Do not connect R3 to production LONG/SHORT/WAIT.
- Do not loosen the two-domain rule using this same replay window.
- Keep PR #70 draft and research-only.
- The next valid test needs an unused holdout or a prospective shadow-evaluation period. Thresholds and policies must be frozen before that evaluation.

The result is not a failure of the project. It is a failed hypothesis, which is useful because it prevents a weak heuristic from being mistaken for predictive improvement.
