# Technical Vision historical replay — Stage 1–6

## Status

Research replay completed successfully on PR #86 branch. The replay is not a strategy backtest and does not establish a trading edge.

Primary run: [GitHub Actions — dense BTC/ETH replay](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46256086526)

## Dataset and method

Source: Binance official public USD-M perpetual futures archive. The app's current live feed is Bybit; this replay deliberately uses a separate, checksum-verified historical source.

| Asset | Timeframe | Candles | Period |
|---|---:|---:|---|
| BTCUSDT | 1H | 2,588 | 2026-08-12 to 2026-11-27 |
| BTCUSDT | 4H | 1,382 | 2026-04-11 to 2026-11-27 |
| BTCUSDT | 1D | 632 | 2025-03-06 to 2026-11-27 |
| ETHUSDT | 1H | 2,588 | 2026-08-12 to 2026-11-27 |
| ETHUSDT | 4H | 1,382 | 2026-04-11 to 2026-11-27 |
| ETHUSDT | 1D | 632 | 2025-03-06 to 2026-11-27 |

- 7,530 analysis snapshots, one per closed candle after the warm-up.
- Every snapshot uses a rolling prefix of 260 closed candles and a fixed 500 ms finality lag.
- The analysis only receives candles available at that snapshot's cutoff. Future OHLC is read only after the decision to label forward returns.
- Dataset integrity: zero invalid rows, duplicates, gaps or off-grid candles across all six series.
- B2-H is evaluated on snapshots with at least one B7 candidate whose matching Shadow state is ALIGNED: 24 snapshots, 189 selected lines. B2-H is contextual evidence, not a directional gate.
- MTF is omitted pending provider-time-spread calibration.

## Results

### B7 / Shadow / Entry Readiness

- 38,039 B7 candidate appearances.
- Shadow states: 14,239 UNCONFIRMED; 17,416 CONFLICT; 5,369 WATCH; 947 PENDING; 68 ALIGNED.
- Entry Readiness: 38,027 WAIT, 12 INVALIDATED, zero MANUAL_REVIEW.

### Technical Vision

| Output | Count |
|---|---:|
| VALID snapshots | 7,530 |
| WAIT | 7,526 |
| SHORT appearances | 3 |
| LONG appearances | 1 |
| Unique scoped setup keys | 2 |
| Selected setups without invalidation | 0 |

All four directional appearances were on BTCUSDT 4H. BTC 1H, BTC 1D and all ETH series produced WAIT only.

The three SHORT appearances were three adjacent snapshots of the same B7 setup. The one LONG appearance was a second setup. All four corresponding Entry Readiness assessments were WAIT.

### Forward labels

These are close-to-close directional returns in ATR units, not executable PnL.

| Horizon | Raw appearances: n / positive rate | First appearance per unique setup: n / positive rate | Unique median return |
|---|---:|---:|---:|
| 5 candles | 4 / 75% | 2 / 50% | +0.717 ATR |
| 10 candles | 4 / 75% | 2 / 50% | +2.065 ATR |
| 20 candles | 4 / 75% | 2 / 50% | +3.170 ATR |

The raw 75% positive rate is misleading because three observations repeat one SHORT setup. Deduplicating by symbol + timeframe + setup_id leaves only two unique scenarios: one SHORT with positive forward labels and one LONG with negative labels at all three horizons. A two-setup sample is far too small to estimate a reliable hit rate or expectancy.

## Interpretation

1. Causal admission, exact B7/Shadow identity binding and scenario-specific invalidation are functioning under the historical replay.
2. Technical Vision is highly selective: only two unique setups across 7,530 snapshots.
3. None of those two scenarios passed Entry Readiness to MANUAL_REVIEW; all four appearances were WAIT.
4. The replay does not justify loosening filters to increase LONG/SHORT frequency. The next work should diagnose why Entry Readiness has no MANUAL_REVIEW cases and why aligned setups are so rare.
5. No profitability claim is made. Fees, slippage, spread, funding, latency, fills, leverage, liquidation, position sizing and intrabar path are not modeled.

## Next validation gate

Freeze the current policy before opening a genuinely unseen historical holdout. Run strict walk-forward/prefix replay, count each setup once, record the exact decision timestamp and entry reference, model fees and conservative slippage, and report net outcomes, stop/target first-touch, drawdown and missed opportunities. Do not tune thresholds on the holdout.
