# R3 Directional Assessment Historical Replay v2

**Status:** preregistered descriptive replay protocol.
**Engine:** `1.0.0-directional-assessment`.
**Policy:** `directional-assessment-v1`.
**Decision authority:** read-only, no production signal.

## Purpose
Evaluate the R3 directional evidence aggregator against the Market Regime-only baseline using the existing pinned BTCUSDT/ETHUSDT Bybit USDT-M historical archive. This is a causal replay, not an untouched holdout.

## Sampling and windows
- 260 closed candles are used as the rolling warm-up window.
- Evaluation windows: 120 calendar days for 1H, 240 days for 4H, 365 days for 1D.
- Sampling stride: 21 bars. This is greater than the maximum 20-bar outcome horizon, so outcome windows do not overlap within a symbol/timeframe series.
- The forecast cutoff is the latest closed candle plus the fixed 500ms research safety lag.
- The R3 prediction file for each series is persisted and SHA-256 sealed before future candles are joined for outcome labels.

## Evidence and baselines
The replay runs the existing B2 structure, zone, setup, regime, impulse, breakout-quality and Shadow modules, then validates the assembled evidence through the R2 Causal Evidence Pipeline before calling R3. Historical B1 snapshots are reconstructed as contract-shaped archive adapters; this is not live B1 REST/provider-timestamp validation.

R3 is compared with:
- the full Market Regime-only directional baseline;
- the matched subset where both R3 and Market Regime issue a directional call.

The report records directional return normalized by pre-cutoff ATR, positive rate, median return, directional coverage, agreement/conflict with Market Regime, and per-horizon counts.

## Independence limits
The 21-bar stride removes overlapping 5/10/20-bar outcome windows. It does not remove dependence between market regimes, setups or timeframes. The pinned archive overlaps prior PR #60/#62 research windows, so this is not a clean independent holdout and cannot be used to tune or promote policy.

## Data source
Pinned archive repository: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`. The archive ends 2025-12-05. It is not a live Bybit feed.

## Limits
No fills, fees, spread, slippage, funding, leverage, sizing, liquidation, PnL or drawdown are modeled. No production LONG/SHORT/WAIT decision is changed. The replay is diagnostic only.
