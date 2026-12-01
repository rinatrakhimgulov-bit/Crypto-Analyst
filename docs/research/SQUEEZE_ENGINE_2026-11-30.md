# Squeeze diagnostic (research only)

Base: research/b2-module-validation-2026-11-30, a91b9edecc1a3c95754271e5c6ca7e3e5368b5ff. This is intentionally not an application deployment. The published Anchored VWAP build was not identifiable through the available GitHub refs; do not merge until the actual integration base is identified.

## Policy bb-kc-sma-tr-v1

20 closes, population standard deviation, Bollinger half-width 2 SD; Keltner half-width 1.5 times simple mean true range over 20 bars, using the preceding close. Both envelopes use the same SMA center. This is an explicit research variant, not a claim of exact parity with any vendor's TTM implementation. No parameter tuning, momentum oscillator or direction score.

State: SQUEEZE when BB half-width < KC half-width, EXPANSION when greater, BOUNDARY when equal, FLAT when KC width is zero. RELEASE only on a direct SQUEEZE to EXPANSION transition; otherwise an exit without expansion is recorded. Initial duration is marked left-censored. The ratio is not a calibrated probability. No direction is emitted. A release does not establish a breakout or profitable entry.

## Input and integration

analyze({candles, cutoff, intervalMs, symbol, timeframe, qualityStatus}). Timestamps are integer milliseconds, candle closeTime must represent availability by cutoff, closed must be true, OHLC must be finite positive numbers and ordered, sequence must be contiguous and qualityStatus VALID. Adapter must establish finality and provenance before calling this module; the diagnostic cannot authenticate input quality by itself. Future bars are excluded; malformed timestamps are rejected. Only the latest state is returned. A caller can replay prefixes for event history. Deduplicate release using event_id. Do not write to LONG/SHORT/WAIT, B7, Shadow, or live journal in this PR.

## Evidence and acceptance

19 synthetic tests executed in an isolated JavaScript runtime against the same implementation and test functions before committing, including 25 prefix comparisons, scale invariance, exact band arithmetic, release uniqueness, and rejection of invalid input. Node test file is committed but no exact-head GitHub Actions run or browser integration is claimed.

Next: validate against independent reference calculations and pinned BTC/ETH 1H/4H/1D OHLCV; compare expansion frequency and magnitude over 3/6/12 subsequent closed bars against matched baseline by regime; record overlapping-event handling, counts and uncertainty. Compare EMA/Wilder variants and threshold sensitivity only on training period; freeze before chronological holdout. Measure false releases and misses against a predefined volatility-expansion target. Direction and trading edge are separate questions. UI and B1 adapter integration after confirmed base and tests.
