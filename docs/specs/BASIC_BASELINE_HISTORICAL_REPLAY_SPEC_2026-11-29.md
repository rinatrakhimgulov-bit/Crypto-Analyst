# R2 — frozen production baseline historical replay

**Status:** preregistered development replay. No production policy changes.  
**Branch:** `research/r2-basic-baseline-historical-replay-2026-11-29`  
**Candidate:** production `BasicAnalyticsEngine` plus read-only `BasicDecisionAuditEngine` from PR #92.

## Question

How often does the existing production LONG/SHORT/WAIT rule issue directional calls across historical BTC/ETH markets, what causes WAIT, and do those calls outperform transparent EMA50 and EMA200 directional baselines on forward close returns?

This replay diagnoses the existing baseline over a multi-year development window. It is not a new strategy experiment and is not an untouched blind holdout.

## Data

- Official Binance USD-M perpetual futures monthly/daily kline archives.
- BTCUSDT and ETHUSDT.
- 1H, 4H and 1D.
- Every ZIP archive is SHA-256 verified against its official `.CHECKSUM` file.
- Each series is checked for OHLCV validity, duplicates, gaps and timeframe grid alignment.
- The scored analysis window begins approximately 2023-10-01 and ends 20 bars before the latest published closed archive data available at capture time. Each timeframe also receives a 400-candle warm-up prefix and a 20-bar forward-label buffer. Exact archive hashes, row counts, warm-up/target/buffer sizes and time ranges are written to `shadow_recent_data/metadata.json`.

## Causal replay protocol

- One decision snapshot per closed candle after 400 warm-up candles; the final 20 archive candles are reserved exclusively for forward labels and are not scored.
- The main chart explicitly requests 400 closed candles from the Bybit adapter. The production engine therefore receives exactly 400 candles per snapshot, matching the live chart path.
- EMA200 is available within this 400-candle input and is reported as calculated-but-not-used by the production decision rule.
- A second EMA200 comparator is calculated causally from the full historical prefix to quantify sensitivity to the shorter 400-candle calculation window; it is not passed into the production engine.
- The analysis cutoff is the candle close time plus a fixed 500 ms finality lag.
- The script asserts that every input candle is closed by the snapshot cutoff.
- The historical B1 quality report is a synthetic VALID wrapper used only after archive integrity and schema checks. It is not a live Bybit/B1 validation.
- The actual production `BasicAnalyticsEngine` object is extracted from the candidate HTML and executed in an isolated VM. The audit engine reconstructs the decision and must match every snapshot.

## Frozen policy

No threshold or production rule is changed:

- LONG requires close above EMA20, rising EMA20, EMA20 above EMA50, and volume ratio at least 1.0.
- SHORT requires the symmetric bearish conditions.
- Otherwise WAIT.

EMA200, B2 structure, support/resistance zones, regime, impulse, B7, Shadow and Entry Readiness are not injected into this baseline rule.

## Outcomes and comparisons

For each LONG/SHORT signal, evaluate 5/10/20 bars ahead in that signal's timeframe:

- direction-adjusted close return in ATR units, using ATR14 at decision time;
- maximum adverse excursion (MAE) and maximum favorable excursion (MFE) in ATR units;
- raw signal appearances;
- first signal per consecutive same-direction episode;
- greedy non-overlapping first-episode signals per horizon.

Compare the same timestamps against the production-window EMA50 baseline, the production-window EMA200 baseline, and a separate causal full-history EMA200 baseline. Report coverage and sample counts alongside outcome statistics. Do not treat repeated appearances as independent trades.

## Required output

- LONG / SHORT / WAIT counts and coverage by symbol/timeframe.
- Primary and all machine-readable WAIT reason-code counts.
- Raw signal appearances, first-per-episode counts and non-overlapping counts.
- Positive rate, median/mean and 10th/90th percentile directional returns.
- Median MAE/MFE.
- EMA50 and EMA200 baseline results.
- Snapshot parity mismatches and future-prefix violations; both must be zero.
- Exact source/data hashes and series date ranges.

## Interpretation boundary

This is development data. The 2025 directional holdouts and the 2026 Technical Vision/recent replay windows have already been opened in prior research. Do not call this run a blind test, do not tune the production rule on it, and do not claim independent statistical significance.

This is not a PnL backtest. It does not model entry execution, spread, fees, slippage, funding, latency, fills, leverage, position sizing, liquidation or drawdown. It does not estimate expectancy.

A future untouched time period must be reserved before any new decision policy is tuned or promoted.
