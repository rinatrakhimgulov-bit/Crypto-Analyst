# B2-H vs trendln: first reproducible benchmark

Status: research candidate; no production integration or algorithm promotion.

Execution note: the expanded candidate uses 96 cutoffs per series; the workflow is defined on the isolated research base branch so the exact PR head can be replayed without merging into `main`. The benchmark retains zero-line cutoffs in paired comparisons.

## Question

On identical closed-candle windows and identical decision cutoffs, does trendln produce trendlines that have better geometric and forward-reaction characteristics than the current causal B2-H engine?

## Frozen inputs

- Dataset repository: mestoness/btc-eth-candles-history
- Dataset commit: 9ca04178df06ce649f00779a49e11094fe5b1c70
- Venue/archive: Bybit USDT-M perpetual OHLCV
- Series: BTCUSDT and ETHUSDT, 1H / 4H / 1D
- Each sample: 260 candles ending at the cutoff; next 20 candles are isolated for forward evaluation
- 96 evenly spaced cutoffs per series
- CSV rows are checked for invalid OHLCV, duplicates, gaps and off-grid timestamps; normalized row fingerprints are recorded in the report.

## Algorithms

- B2-H: current repository implementation, engine 1.0.0-b2h, frozen balanced policy.
- trendln 0.1.18:
  - METHOD_NSQUREDLOGN
  - METHOD_HOUGHPOINTS
  - METHOD_HOUGHLINES
- Shared extrema policy for trendln: METHOD_NUMDIFF, accuracy 2, include_edge false.
- trendln receives only the 260 candles available at the cutoff. No forward candles are passed into either algorithm.
- trendln output is restricted to rising support candidates from minima and falling resistance candidates from maxima; up to four per side, matching B2-H's selected-line cap.

## Shared forward evaluation

- ATR is calculated only from the 260-candle input window.
- A forward contact occurs when a future candle range intersects the projected line within 0.35 x cutoff ATR.
- Independent contacts are separated by at least three bars.
- A forward close-through occurs when a future close crosses the projected line by 0.25 x cutoff ATR.
- A candle that both intersects the tolerance band and closes through the break buffer is classified as a break, not a successful contact. Once broken in the forward window, later contacts are not counted as reactions. After the first valid contact, five-bar favorable/adverse excursions are measured in ATR, truncated at the first break.
- The report includes line-weighted metrics plus equal-weighted per-cutoff averages, cutoff coverage, and paired B2-H-versus-trendln contact-rate differences on identical cutoffs. Zero-line cutoffs contribute zero to all-cutoff contact yield and remain visible in coverage; contact rate conditional on producing lines is reported separately. Candidate counts, contact rate, close-through rate, anchor span/age, and median post-contact excursions remain visible.
- Primary B2-H metrics include only lines in ACTIVE or THIRD_TOUCH_CONFIRMED state at cutoff. BROKEN, BROKEN_AGAIN, EXPIRED, RECLAIMED and missing-state lines are counted separately and excluded from the clean-active comparison.
- To avoid comparing B2-H active lines against stale external geometry, trendln candidates pass an as-of-cutoff admission filter: both endpoint extrema must be within 0.35 ATR of the fitted regression line; any prior close-through between the anchors or after the right anchor becomes available (rolling ATR(14) × 0.25), no independent inter-anchor contact episode, anchor separation outside 5–160 bars, age of 200 bars, unavailable anchor ATR, or slope above 0.10 ATR/bar excludes the line. The post-anchor lifecycle check starts two candles after the right anchor to match B2-A's right_strength=2 confirmation delay; the two candles needed to confirm the pivot are not treated as post-availability lifecycle events. The four-line-per-side cap is applied after admission, not before it. This approximates B2-H constraints but does not make the underlying pivot-generation methods identical. Raw candidate counts and rejection reasons remain in the report.
- Median touch episodes is reported both across all eligible lines and among lines that received at least one forward touch, so a zero overall median is not mistaken for a broken counter. Favorable/adverse excursions are non-negative distances; a side that does not move in the measured direction is recorded as zero.

## Interpretation limits

- This is a geometry and forward-reaction comparison, not a trading strategy or profitability test.
- Forward windows can overlap; line observations are not statistically independent.
- The archive's B1 VALID envelope is synthetic in the existing replay helper; live B1 validation is not run.
- No fees, funding, spread, slippage, fills, leverage, sizing, stops, targets, liquidation, drawdown or PnL are modeled.
- trendln's returned ranking is retained as supplied by the library; this is not a hyperparameter optimization exercise.
- Hough scale for HOUGHPOINTS is 0.10 x cutoff ATR, floored at 0.01 price units. HOUGHLINES uses 0.0099 price units, deliberately below trendln's 0.01 padding so the integer rasterizer has a full-pixel safety margin. A high-range regression test forces the image to its 1,146-row cap.
- No result from this experiment may be wired into B2-H, the app, B7, or LONG/SHORT/WAIT without a separate review and independent validation.

## Acceptance

1. Exact-head workflow succeeds, passes the admission regression tests (including stale/broken geometry, endpoint fit, anchor span, slope, inter-anchor contact, pivot confirmation boundaries, cap order, forward invalidation, high-range Hough rasterization and non-negative excursions), and uploads the machine-readable report.
2. All six series pass archive integrity checks and have the expected cutoff count.
3. All methods are evaluated on the same cutoff windows; method-specific failures are reported, not silently dropped.
4. B2-H state filtering is verified; invalid and reclaimed lines are not mixed into clean-active metrics.
5. External trendln candidates pass the same as-of-cutoff active-line admission concept as B2-H; raw and admitted counts are reviewed separately.
6. The report's provenance, caveats and per-series breakdown are reviewed before any conclusion.
