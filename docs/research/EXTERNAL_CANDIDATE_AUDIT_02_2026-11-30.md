# External Candidate Audit 02 — pytrendline and zone-clustering source review
**Date:** 2026-11-30  
**Branch:** `research/external-algorithm-benchmark-2026-11-30`  
**Scope:** deeper source-level review of two first-priority external candidates and their comparability to B2-H/B2-D. No production code changed.

## 1. pytrendline: useful geometry search, but not a drop-in causal engine

Repository: [ednunezg/pytrendline](https://github.com/ednunezg/pytrendline)  
License: MIT. PyPI release 1.0.1 dates to June 2021; the repository's current master activity is recent, so the exact commit must be pinned for a reproducible adapter.

### What the algorithm actually does

- Scans candidate point pairs and draws a straight line between each pair.
- Accepts lines with a minimum number of price points within a tolerance.
- Uses candle-body crossing and breakout tolerance to reject lines considered broken.
- Scores candidates primarily using average candle range / mean line error multiplied by (2.5^{num\_points}).
- Groups near-duplicate lines by slope and projected last price.
- Its default search is cubic in candle count; restricting endpoints to pivots reduces the search.

### Causality and implementation observations

1. **Pivot confirmation is delayed.** `get_pivots()` compares a candidate with candles on both sides, including the next-side neighborhood. The source does not return a separate pivot confirmation/availability timestamp. The pivot's visual index must not be mistaken for the time it became knowable.
2. **The final candle is forcibly inserted as a pivot.** The function explicitly adds both first and last indices to the pivot set. A last-candle pivot is therefore provisional by construction and must not be admitted as a confirmed swing.
3. **Line evidence can include candles after its two geometric endpoints.** The implementation scans forward from the first endpoint to count later contacts and identify breaks. This is acceptable only if the entire calculation is rerun on each historical prefix and the result is considered available at the cutoff where its minimum evidence first exists.
4. **Breakout date assignment appears incorrect.** In the inspected source, `breakout_index` is set to candle `k`, but `breakout_date` is assigned the date at `i` (the first line endpoint), not `k`. Do not use the reported breakout date without a test/fix in an isolated adapter.
5. **Scoring is strongly touch-count dominated.** The default factor (2.5^{num\_points}) can overwhelm modest differences in fit error. This ranking must be challenged with synthetic noisy/choppy fixtures and sensitivity analysis; it is not evidence that the top-ranked line is the most meaningful.
6. **Global extrema are calculated over the supplied prefix.** This does not leak beyond the current cutoff if each prefix is isolated, but it means line ranking may change as the prefix grows. Prefix stability must be measured.
7. **Computational cost is material.** The exhaustive scan is documented as O(N^3); it is an offline benchmark candidate before any live/browser integration.

### Preliminary comparison with B2-H

B2-H already has a stricter causal contract: it consumes admitted B2-A/B2-B pivots, checks source/confirmation/availability timestamps, builds lines only from available anchors, normalizes slope/tolerance by ATR, requires independent touch episodes according to policy, limits line lifetime/count and distinguishes line availability from source pivot time.

Therefore pytrendline's plausible contribution is not better causality. Its contribution is a different geometric candidate search, duplicate grouping and touch/error ranking.

**Decision: ADAPT_IDEAS / OFFLINE_BENCHMARK_ONLY.** Keep B2-H as baseline. Build an adapter only after pinning the exact commit and implementing prefix replay, dropping the synthetic last pivot, correcting breakout event timestamps, and reporting candidate availability separately from line origin.

## 2. trendln: a second, more mature geometric reference

Repository: [GregoryMorse/trendln](https://github.com/GregoryMorse/trendln)  
License: MIT. Repository metadata inspected 2026-11-30 reports approximately 739 stars and recent activity (2026-11-28). Stars/activity are discovery signals, not quality evidence.

The project provides multiple extrema and trendline methods, including numerical/gradient-based extrema and line fitting / Hough-transform approaches. It is worth adding as a second independent reference because it is not simply another fork of the same pytrendline exhaustive pair scan.

Caution: the library is primarily designed for batch analysis. Any full-series extrema detection, line fitting, ranking or Hough transform must be run independently on each historical prefix before it can be used as a causal comparator. Its returned line endpoints are not automatically availability timestamps. Need inspect and pin the exact method/parameters before writing an adapter.

**Decision: RESEARCH_NEXT.** Add a focused source audit of the selected extrema and trendline methods before benchmarking.

## 3. Support/resistance clustering: candidate remains weakly evidenced

Repository: [hari-ghatole/support_resistance_py](https://github.com/hari-ghatole/support_resistance_py)  
The README describes two AgglomerativeClustering approaches: cluster ZigZag pivots, or cluster all selected high/low prices. A fork [xucian/py.trading.support_resistance](https://github.com/xucian/py.trading.support_resistance) exposes the same concept.

The GitHub repository metadata inspected for both repositories reports no declared license. Neither should be copied into Crypto Analyst unless licensing is clarified.

Method-level issues to test:
- ZigZag pivots can repaint or be delayed; use only confirmed B2-A pivots with availability timestamps.
- Clustering every high/low may treat dense sequences of adjacent candles as many independent reactions.
- Fixed merge distances / percentages are not automatically comparable across BTC, ETH and high-volatility altcoins.
- Cluster count and level position can be sensitive to lookback window and linkage threshold.
- A cluster center alone does not model zone width, role reversal, freshness, penetration, rejection or break lifecycle.

**Decision: ADAPT_IDEAS_ONLY.** Implement an independent, small agglomerative clustering benchmark using existing confirmed B2-A pivots. Use ATR-normalized distance, independent touch episodes and prefix replay. No source reuse.

## 4. Benchmark design correction

A fair trendline comparison must compare *events available at cutoff*, not just visually similar lines on a completed chart.

For every cutoff T:
1. Supply only closed candles with close + finality lag <= T.
2. Supply only B2-A pivots whose `available_at_ms <= T`.
3. Run B2-H.
4. Run each external adapter from scratch on exactly the same prefix.
5. Record each candidate line's origin, second anchor, third/qualifying touch time, first violation/break time and availability time separately.
6. Compare line fit, independent contacts, violations, break detection delay, duplicate count, line churn between adjacent cutoffs and runtime.
7. Never let a line's later survival or future reaction influence its score at an earlier cutoff.

For zones:
1. Use only confirmed B2-A pivots available at T.
2. Cluster their prices with ATR-scaled distance.
3. Compare cluster zones to B2-D on width, independent reaction episodes, freshness, role reversal, penetration and close-confirmed breaks.
4. Do not label every candle inside a cluster as an independent touch.

## 5. Data limitation and honest next step

No representative frozen OHLCV replay dataset was available in this source-review task. Therefore this audit makes **no claim** that pytrendline, trendln or clustering improves accuracy, and no numerical performance comparison is reported.

Next required artifact is a deterministic benchmark fixture set and adapter, kept on this research branch only. At minimum include:
- clean rising support / falling resistance;
- flat range with repeated equal highs/lows;
- noisy trend with wick contacts and body violations;
- gap through a line/zone;
- false breakout and close-confirmed breakout;
- volatile regime transition;
- prefix ending on a provisional last-candle extreme.

**Current decision: no integration approved. B2-H/B2-D remain the baselines pending a fair, causal comparison.**
