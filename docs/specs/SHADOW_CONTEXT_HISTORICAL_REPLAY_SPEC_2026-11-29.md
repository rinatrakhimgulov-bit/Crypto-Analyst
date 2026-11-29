# Shadow Context Historical Replay and Threshold Sensitivity

## Objective
Measure how the read-only Shadow Decision Engine's opposing-zone proximity buckets affect historical scenario classifications. This is a research replay, not strategy optimization.

## Frozen dataset and sampling
- Source: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`.
- Venue: Bybit USDT-M perpetual archive; coverage ends 2025-12-05.
- Series: BTCUSDT and ETHUSDT, each on 1h, 4h and 1d.
- Snapshot window: 260 closed candles.
- Sampling stride: 336 1h bars, 84 4h bars, 14 1d bars (approximately 14 calendar days).
- Each snapshot builds B2 structure/zones, B7 setup candidates, Market Regime v1, B2-D Zone Context, B2-E Breakout Quality and Market Impulse before invoking Shadow Decision Engine.
- B1 is a synthetic VALID research wrapper after CSV integrity checks. Historical provider timestamps and live B1 quality validation are not replayed.

## Threshold sensitivity grid
Eight frozen variants are compared:
- VERY_NEAR boundary: 0.20, 0.35 or 0.50 ATR.
- NEAR boundary: 0.50, 0.75 or 1.00 ATR, subject to NEAR > VERY_NEAR.
- Baseline: 0.35 / 0.75 ATR.

The Shadow Decision Engine accepts an optional second-argument threshold override for research. The application calls the engine without overrides and therefore retains the baseline defaults. Each output records the exact thresholds used.

## Causality and outcomes
- Only same-snapshot upstream outputs are admitted.
- Zone and breakout evidence must be available no later than the analysis cutoff.
- B7 candidates must be available no later than the cutoff.
- The future close is used only after classification to calculate direction-adjusted close return in pre-cutoff ATR units at 5/10/20 bars.
- Outcomes are grouped by zone state, Shadow state, regime alignment, impulse alignment, combined alignment pair and retest assessment; each group reports sample count, median directional return and positive-return rate.
- Candidate diagnostics count regime/impulse alignment pairs and reason codes, allowing investigation of why ALIGNED is rare without changing admission policy.
- Candidate state transitions relative to baseline are reported for every threshold variant.

## Interpretation limits
- Snapshots are sampled, not every candle; short-lived events can be missed.
- Windows and setup appearances overlap and are not independent observations.
- Direction-adjusted close returns are not trades, PnL or expectancy. There are no entry/exit rules, fees, funding, slippage, leverage or position sizing.
- This archive ends in 2025 and cannot establish performance in 2026 conditions.
- The threshold grid is a sensitivity analysis, not optimization. Do not select a policy for production solely because it creates a preferred classification distribution or higher historical returns.
- No threshold is promoted into the production LONG/SHORT/WAIT path by this work.


## Observed results (candidate head d815a822)
- 780 sampled snapshots across six BTC/ETH timeframe series produced 2,288 B7 candidate appearances (2,230 confirmed, 58 pending).
- Baseline 0.35/0.75 ATR states: CONFLICT 928, UNCONFIRMED 966, WATCH 333, ALIGNED 3, PENDING 58.
- Moving VERY_NEAR to 0.20 changed 32 candidate states; moving it to 0.50 changed 41. Changing only the NEAR boundary from 0.50 to 0.75 or 1.00 did not change aggregate shadow-state counts in this sample, although zone-state labels changed.
- Baseline forward returns by zone state were inconsistent across horizons and series; aggregate medians do not establish a directional edge.
- No threshold change is justified. Keep 0.35/0.75 as an unpromoted baseline. Investigate the rarity of ALIGNED classifications separately, without weakening admission rules by guesswork.


## Diagnostic extension
The replay report also pools outcome summaries by Shadow state and by upstream alignment dimensions. These are descriptive diagnostics on overlapping candidate appearances. They must not be read as independent observations or trade-level expectancy. A very small group (especially ALIGNED) is underpowered and must be reported with its sample count.


## Regime/impulse confluence diagnostic
Across 2,288 candidate appearances, regime alignment was ALIGNED 467 / NEUTRAL 1,446 / CONFLICT 375. Impulse alignment was SUPPORTS 19 / CONFLICTS 17 / NO_CONFIRMATION 2,252. Only four appearances had both regime and impulse aligned; three reached final ALIGNED after zone/retest checks.

This is not a reliable estimate of impulse confirmation frequency: the replay samples every ~14 days while the impulse engine evaluates a short recent event window. Dense sampling is required before using this distribution to judge impulse sensitivity or confluence quality.


## Dense recent-window follow-up — 2026-11-29

The separate dense replay uses the official Binance USD-M public archive with SHA-256 verification and samples every closed candle. Initial dense validation succeeded on `bbc0570d935678f1926c77b67a6bf054d0337f4c` (workflow `46226147237`). After correcting stale provider/cadence text in the report metadata, exact-head validation succeeded on `16e50ec361bc944628ea615a5f0e423bc70ffd59` (dense workflow `46226420648`, corrected artifact `15295618221`). The initial artifact is superseded.

- 2,840 snapshots and 12,701 candidate appearances across BTCUSDT/ETHUSDT × 1H/4H/1D.
- Impulse alignment: SUPPORTS 110, CONFLICTS 112, NO_CONFIRMATION 12,479. The dense cadence now observes the three-bar impulse window; the low SUPPORTS count is therefore not attributable to the previous 14-day sampling gap.
- Final ALIGNED state: 25 appearances. Directional forward close returns in pre-cutoff ATR units: 5 bars n=25, median +0.31379 ATR, positive rate 56%; 10 bars median -0.73138 ATR, positive rate 40%; 20 bars median +0.16145 ATR, positive rate 52%. The sample is inadequate for inference.
- Baseline zone thresholds remain 0.35/0.75 ATR. No threshold or production decision behavior is promoted.
- Next experiment should isolate impulse policy sensitivity (window length, displacement, range expansion, volume expansion and directional pressure) while holding the rest of the analysis constant. Compare classification frequency, shadow-state transitions and descriptive forward outcomes. Do not select parameters solely to increase SUPPORTS or ALIGNED counts.


### Dense snapshot provenance correction — 2026-11-29

The dense replay now stamps the synthetic B1 snapshot provider metadata as `binance-um-archive` / `binance`. The sparse pinned archive retains `bybit-v5-rest-archive` / `bybit`. The report exposes and validates this distinction. Exact code/test head: `0753a0a3c7b9b7aed207ebd07af8f7941a4263cd`; dense workflow `46226737904`, corrected artifact `15295683510`.
