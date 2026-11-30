# External Candidate Audit 01 — source-level findings
**Date:** 2026-11-30  
**Branch:** `research/external-algorithm-benchmark-2026-11-30`  
**Scope:** read-only source review and comparison against current B2 modules. No production changes.

## 1. Important finding: popular SMC library has causal-timing hazards

Repository: [joshyattridge/smart-money-concepts](https://github.com/joshyattridge/smart-money-concepts)  
Inspected source: `smartmoneyconcepts/smc.py`, current `master`, version string `0.0.27`.  
License: MIT.

The current source still uses a centered swing window with future bars in `swing_highs_lows()`. Its FVG detector uses `shift(-1)`, so the third candle is needed to define the gap while the returned FVG is indexed at the middle candle. The BOS/CHoCH implementation also computes a structural sequence from later swings and exposes `BrokenIndex` as the candle where the level was crossed.

The project's own open issues document two distinct timing concerns:
- [Issue #101](https://github.com/joshyattridge/smart-money-concepts/issues/101): centered-window swing detection uses future bars; the issue reports inflated example backtest results when the future-window bias is removed.
- [Issue #114](https://github.com/joshyattridge/smart-money-concepts/issues/114): BOS/CHoCH can be returned several candles after `BrokenIndex`, because a later swing is required to identify the event. The issue's example reports a 10-candle confirmation requirement and a 11-candle difference between break candle and event availability.

**Decision:** `ADAPT_IDEAS`, not direct adoption. It is a useful reference for SMC definitions and has an MIT license, but its output indices must never be treated as event-availability times. Any comparison adapter must run the function on every historical prefix and record the first prefix where each event becomes observable. The resulting `available_at` must be that prefix's cutoff, not the library's pivot or BrokenIndex. The FVG must similarly be made available only after the third candle has closed. Test the latest source on the exact pinned commit before future re-evaluation.

## 2. Current B2 baseline already contains several stronger safeguards

The following points were confirmed by source inspection on the PR #86 base branch:

### B2-A — causal swing engine
- Uses a closed-candle symmetric window with explicit left/right strengths.
- Stores `source_time_ms`, `confirmed_at_ms`, and `available_at_ms` separately.
- Requires the finality safety lag and excludes forming/unknown candles.
- Emits pivots ordered by availability, not merely by where the extremum visually occurred.

This is the right general pattern for any symmetric fractal algorithm: the pivot's source time and the time it became knowable are distinct.

### B2-B — swing sequence
- Consumes B2-A pivots and validates their identity/timestamps.
- Orders pivots by `available_at_ms`.
- Tracks HH/HL/LH/LL comparison labels and superseded/ambiguous pivots.
- Excludes same-candle dual high/low pivots from directional sequence.

### B2-C — structure
- Revalidates the upstream B2-A/B2-B evidence and candle provenance.
- Reconstructs expected sequence history rather than blindly trusting upstream labels.
- Must remain the baseline for BOS/CHoCH comparisons.

### B2-D — support/resistance zones
- Uses ATR-normalized distance for active-zone selection.
- Tracks touch evidence and availability separately.
- Separates accepted, superseded and ambiguous touch counts.
- Selects nearest active support/resistance rather than treating every historical cluster as equally relevant.

### B2-E — breakout/retest lifecycle
- Uses explicit retest windows and confirmation windows.
- Distinguishes successful, failed, expired, pending and unresolved retests.
- Treats a gap close beyond the failure boundary as a failed breakout even if price never intersects the zone again.
- Uses candle-close confirmation and explicit availability timestamps.

### B2-H — trendlines/rays
- Builds geometry from causal B2-A/B2-B pivots.
- Has ATR-normalized slope/tolerance parameters, independent touch-episode constraints, line lifetime limits and explicit break logic.
- It is a causal, read-only geometry module, not a directional signal generator.

**Initial conclusion:** the external SMC library is not obviously a better replacement for B2-A/B/C. The current in-house modules have more explicit provenance and availability contracts. External candidates should be used to challenge edge cases, semantics and parameter choices, not replace these modules on reputation alone.

## 3. Trendline candidate: pytrendline

Repository: [ednunezg/pytrendline](https://github.com/ednunezg/pytrendline)  
License: MIT.  
Current README describes:
- pivot-based support/resistance trendline search;
- candidate lines tested for minimum touch count and maximum point-to-line error;
- candle-body crossing / breakout checks;
- duplicate grouping by slope and last price;
- default exhaustive search with O(N^3) runtime.

Potential value for B2-H:
- candidate ranking based on touch count and fit error;
- duplicate line grouping;
- configurable pivot anchoring;
- explicit breakout-line handling.

Risks:
- a full-series run can inspect candles after an earlier decision time; the result is not automatically causal;
- O(N^3) exhaustive scanning may be too expensive for live incremental use;
- the score's exponential preference for touch count needs sensitivity testing;
- its line geometry and tolerance units must be normalized before comparing with ATR-based B2-H.

**Decision:** `ADAPT_IDEAS`. Use as an offline benchmark first. Run separately on every prefix; compare only lines and break events knowable at that cutoff. Do not copy its ranking score without calibration.

## 4. Support/resistance clustering candidate

Repository: [hari-ghatole/support_resistance_py](https://github.com/hari-ghatole/support_resistance_py)  
GitHub repository metadata reports no declared license. The repository has not shown a license file in its visible root.

The README describes two clustering modes:
- ZigZag pivot-price clustering;
- raw high/low-price clustering;
- AgglomerativeClustering with merge distance/percentage;
- mean or median representative price;
- optional touch scoring.

Potential value: alternative clustering baseline for B2-D.

Risks:
- no declared license: do not copy source code;
- raw high/low clustering can create dense clusters from repeated nearby candles rather than independent swing episodes;
- fixed percentage merge distance may behave inconsistently across volatility regimes;
- ZigZag pivot detection can repaint unless confirmed pivots and availability times are handled explicitly;
- README warns that its touch scorer is slow.

**Decision:** `ADAPT_IDEAS` only. Independently implement a small clustering benchmark if the underlying formula is useful; no source reuse without licensing clarification.

## 5. Indicator library and chart workbench

### Bipins.Trading
Repository: [bipindra/Bipins.Trading](https://github.com/bipindra/Bipins.Trading). GitHub metadata currently reports `license=null`. README lists a large set of batch/streaming indicators including VWAP, Volume Profile, ATR, ADX, Fractals, ZigZag, channels and statistical features. It also describes a .NET backtest/strategy framework.

**Decision:** useful catalogue for identifying missing indicator families, but no source-code reuse until a license is declared. Its small public footprint and README-level test claims are not sufficient for adoption.

### Kandle
Repository: [Kernel-Hunter/kandle](https://github.com/Kernel-Hunter/kandle). MIT license. TypeScript/browser chart workbench with crypto exchange feeds, 36 indicators, drawing tools, volume profile, bar replay, chart scripts and backtesting.

**Decision:** UX, bar-replay and chart-interaction reference only. It is not a replacement for the Crypto Analyst analysis engine. It may help later when comparing the chart-reading workflow and visual controls.

## 6. Comparative result so far

| Area | Current Crypto Analyst baseline | External candidate | Preliminary decision |
|---|---|---|---|
| Swing/structure | Causal timestamps and availability-ordered sequence | smart-money-concepts | Keep current; use external edge cases and definitions |
| BOS/CHoCH | B2-C validates causal upstream sequence | smart-money-concepts | Keep current; external library has documented event-availability delay |
| Zones | ATR-normalized active zones and touch evidence | support_resistance_py | Benchmark clustering ideas only; license unclear |
| Trendlines | Causal B2-H based on confirmed pivots | pytrendline | Offline comparison for ranking/geometry only |
| Indicator breadth | Existing regime/impulse/volume/breakout metrics | Bipins.Trading | Catalogue only until license and code audit |
| Chart UX/replay | Current single-file HTML chart | Kandle | UX/replay reference |

## 7. Next experiment

The first quantitative comparison should be **B2-H versus pytrendline**, because the candidate has an explicit, inspectable line-search and duplicate-ranking algorithm and a permissive MIT license.

Protocol:
1. Pin exact source commits and preserve their license notices.
2. Use the same frozen BTCUSDT/ETHUSDT OHLCV prefixes and the same cutoff timestamps.
3. Run pytrendline separately on each prefix; do not score a line using candles beyond that prefix.
4. Compare line count, independent touches, maximum ATR-normalized deviation, candle-body violations, first close-confirmed break time, stability across adjacent prefixes and runtime.
5. Compare against B2-H on the same fixtures.
6. Do not let line-ranking results change LONG/SHORT/WAIT.

The second experiment should compare B2-D with an independently implemented agglomerative pivot-clustering baseline, using the existing causal B2-A pivots rather than an unconfirmed ZigZag.

**Current decision remains research-only. No production code, PR #86 behavior, or main branch was changed.**
