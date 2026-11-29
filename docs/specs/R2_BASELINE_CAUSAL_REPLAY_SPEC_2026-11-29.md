# R2 — frozen production baseline causal replay

Date: 2026-11-29  
Status: implementation in draft PR; exact-head replay and report validation pending.

## Objective

Measure the existing production LONG/SHORT/WAIT baseline on a pinned BTC/ETH perpetual-futures archive before changing the decision policy. This is a diagnostic evaluation of the current rule, not a strategy PnL backtest.

## Frozen production rule

The replay reproduces the rule in `BasicAnalyticsEngine.analyze` using the same rolling candle window as the main app:

- LONG: last closed close > EMA20; EMA20 > previous EMA20; EMA20 > EMA50; current closed-candle base volume / mean of the preceding 20 closed candles >= 1.0.
- SHORT: symmetric bearish conditions.
- WAIT: any required indicator unavailable or any directional/volume condition not satisfied.

Indicator calculations are copied from the production engine:
- EMA uses SMA seed over the first N closes and recursive alpha 2/(N+1).
- ATR14 uses true ranges from candles 1..14 for the initial mean, then Wilder smoothing.
- Main app requests 400 raw Bybit kline rows. At a historical cutoff immediately after the last closed candle, the next candle is forming and excluded from `closedCandles`, leaving 399 closed candles for the main chart analysis. Replay recalculates indicators from the trailing 399 closed candles at every cutoff.
- EMA200 is calculated within that 399-candle window for comparison only; it is not part of the production direction rule.
- The volume ratio uses the current closed candle and only the 20 prior closed candles.

## Dataset and scope

Pinned source: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`.  
Venue label in the source archive: Bybit USDT-M perpetual.  
Series: BTCUSDT and ETHUSDT, 1H/4H/1D.  
The archive ends 2025-12-05. It overlaps prior project research and is not an untouched blind holdout.

The replay validates each CSV for invalid OHLCV rows, duplicates, gaps and off-grid timestamps. A regression test changes a candle older than the rolling 399-candle window and verifies that the current prediction inputs and decisions do not change. It records source commit and SHA-256 per CSV.

## Causal protocol

- Predictions are generated at every closed candle in the defined evaluation window.
- Each prediction uses only candles up to and including its own closed candle.
- Three prefix-invariance checks per series recompute indicator and decision outputs from truncated prefixes and compare them with the full-series computation at the same cutoff.
- Indicator initialization is restricted to the same trailing 399 closed candles that the main app receives from its 400-row raw request after excluding the forming candle.
- Prediction JSON is written and SHA-256 sealed before future labels are joined.
- Forward outcomes use 5/10/20 future candles.
- Repeated same-direction signal appearances are grouped into episodes. WAIT or an opposite direction closes an episode.
- A greedy non-overlapping episode sample is reported for each horizon so overlapping outcome windows are not counted as independent events.

## Comparators

1. Production baseline.
2. Same EMA20/EMA50 rule with the volume filter removed.
3. EMA50 price position plus EMA50 slope.
4. EMA200 price position plus EMA200 slope.
5. A simple 2-of-3 majority across the three EMA comparators above.

These are transparent technical baselines. The EMA200 and majority variants are research comparators, not production signals. They are not represented as the project's Market Regime engine. A true regime-only comparison is deferred until the causal regime module can be run on the same exact snapshots without importing an unreviewed branch wholesale.

## Reported measures

Per symbol/timeframe and aggregate:
- LONG/SHORT/WAIT distribution and WAIT reason frequencies.
- Signal appearances, directional episodes and non-overlapping episode counts.
- Positive close-return rate and median directional return in ATR units.
- Median MFE/MAE in ATR units using future candle highs/lows over each horizon.

MFE/MAE are descriptive excursions. They do not model intrabar ordering, fills, stops, targets or executable trade paths.

## Explicit limitations

No fees, spread, slippage, funding, latency, fills, leverage, position sizing, liquidation, drawdown or expectancy are modeled. The results cannot establish profitability. The archive is not a blind holdout and cannot be used to claim out-of-sample predictive edge for a new policy.

## Gate

Do not change production LONG/SHORT/WAIT thresholds based on this report alone. Review per-series outcomes, episode-level outcomes, non-overlapping samples and baseline comparisons first. Reserve a genuinely untouched period before tuning any alternative policy.
