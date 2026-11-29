# TA-0 Technical Analysis Audit and First Implementation — 2026-11-29

## Scope and audited source

This audit distinguishes the currently merged `main` application from the latest integrated development candidate. They are not the same source tree.

- `main` at audit time: application HTML blob `6b5521195454bc3d3be3e18cc7f4fb10682ee48b`.
- Integrated candidate: PR #67 head branch `integration/r2-causal-evidence-pipeline-2026-11-29`, HTML blob `86fca755d46137dfe4c5f4e3636cb0bbf2b4ed9d` at audit start.
- PR #67 is draft/unmerged and stacked on the Entry Readiness candidate. Its features must not be described as released on `main`.
- The B2-A…B2-G source/inline parity and historical structural replay audit is recorded in `docs/audits/B6_ANALYTICS_CORE_AUDIT_2026-11-28.md`.

## Capability matrix

| Technical capability | Existing evidence | Assessment / limitation |
|---|---|---|
| Swing highs/lows | B2-A causal swing engine | Implemented. Pivot is displayed only after right-side confirmation and finality lag; not at the source candle as if known immediately. |
| HH / HL / LH / LL | B2-B swing sequence | Implemented with explicit same-candle ambiguity and supersession handling. |
| BOS / CHoCH / sweep | B2-C structure state machine | Implemented as causal structure events. This is chart evidence, not a trade instruction. |
| Support / resistance | B2-D zone clustering | Implemented. Zone freshness/decay is not yet classified; 0.10% cluster span is exploratory, not calibrated. |
| Breakout / retest lifecycle | B2-E | Implemented with pending/success/failure/expiry states and historical zone reconstruction. Thresholds remain exploratory. |
| False breakout / reclaim setup | B7 | Candidate detector exists in the integrated branch. It is a research candidate, not evidence of profitability. |
| Trend continuation after correction | B7 + candle features | Rule path exists; the prior sampled historical replay did not produce this candidate type. Unit fixtures are not proof of market frequency or edge. |
| Multi-timeframe structure | B2-F | Implemented as an isolated context engine. Live provider-time spread is not calibrated, so it is not a hard directional gate. |
| Chart projection | B2-G | Projects causal pivots, events, zones and retest lifecycles to the chart. |
| Trendlines / rays | B2-H added in this PR | First deterministic implementation: rising support from two confirmed higher lows and falling resistance from two confirmed lower highs; third-touch and break status are separate. Rays appear only from the time they become knowable. |
| Parallel channels | Not implemented | Future work. Requires two validated boundary lines and explicit channel width/parallelism rules. |
| Manual drawing tools | Not implemented | Future work: user-drawn rays, horizontal levels and range boxes with persistent coordinates. |
| Geometric formations | Partial / absent | No complete causal detector for triangles, wedges, flags, head-and-shoulders, double tops/bottoms. Do not infer formations from visual resemblance alone. |
| Candle patterns | B7 candle-feature calculation | Body/wick ratios, engulfing, hammer/shooting-star style rejection and doji are available as evidence features; standalone pattern signals are not enabled. |
| Volume participation | B7 volume ratio | Relative volume context is available where data supports it. Volume Profile, VWAP and Footprint are not implemented. |
| Market Journal | B5 candidate | Immutable local observations, follow-ups, separate actual trades and versioned JSON backup/restore are implemented on a stacked candidate branch, not on `main`. iPhone Safari owner acceptance remains required. |
| Strategy library | Not yet validated as a product feature | B7 is a small setup-candidate layer, not a proven strategy library. B8 research must not be confused with actual PnL validation. |

## Historical evidence and limits

- B2 historical structural replay processed BTCUSDT and ETHUSDT 1H/4H/1D archives through 2025-12-05 and checked prefix invariance and parameter sensitivity. It did not simulate trades, costs, expectancy or drawdown.
- The B6 audit found that the 160-candle production window reproduced the final full-history structure state in the tested six symbol/timeframe series. This is not a universal lookback guarantee.
- B7 sampled replay produced 40 candidates (36 confirmed, 4 pending) in 30 rolling windows. The sample did not produce a trend-continuation candidate. This is a detector exercise, not a strategy backtest.
- Prior directional holdout results were poor. No current module should be described as having a demonstrated predictive edge.
- Historical archives and synthetic B1 wrappers do not prove current Bybit live-data correctness. Real iPhone/Safari validation remains a separate gate.

## B2-H first increment in this PR

B2-H consumes only the active B2-B swing sequence and the matching B1-valid snapshot.

- Requires matching snapshot, symbol, timeframe, cutoff, B1 policy and B2 engine identities.
- Uses only pivots available by the analysis cutoff.
- Requires two higher lows for rising support or two lower highs for falling resistance.
- Reports a third-touch confirmation only when a later confirmed swing pivot is within the declared line tolerance.
- Marks a ray broken only after a closed candle and finality lag make the break available.
- Returns a provisional line when there are only two anchors; it does not label it as a confirmed trendline.
- The chart begins drawing the ray at its availability time, not back at the first anchor. This avoids visual look-ahead in historical review.
- The line tolerance and anchor separation are versioned exploratory display policies, not optimized trading parameters.
- B2-H is a chart-annotation layer only. It does not alter LONG/SHORT/WAIT, B7, Shadow, Entry Readiness or journal records.

## Remaining technical-analysis roadmap

1. Complete and validate B2-H chart integration and exact source/inline parity.
2. Add channel detection only after boundary-line tests are stable.
3. Add user-drawn horizontal levels, rays and range boxes, with explicit persistence and no effect on automatic analysis unless the user opts in.
4. Improve zone freshness/relevance classification and expose why a level remains on screen.
5. Add a causal geometric-pattern layer with explicit formation, confirmation, invalidation and expiry; start with a small set rather than a catalog.
6. Expand candle/volume context and test whether it adds information beyond B2 structure.
7. Add Volume Profile/VWAP only after a clear data contract and visible analytical use case. Footprint is deferred until reliable trade-level data is available.
8. Build historical replay views that hide future candles, freeze the model/policies and report what was knowable at each cutoff.
9. Only after the technical reading is reproducible should candidate strategies be researched and evaluated with independent out-of-sample data, costs, funding and slippage.
10. Use B5 journal observations as prospective evidence. The journal records what the application saw; it does not automatically train or rewrite production rules.

## Acceptance principles

- No look-ahead: every marker, line, pattern and zone has a source time and an availability time.
- No silent use of forming candles to confirm closed-candle patterns.
- Distinguish detection, confirmation, invalidation and expiry.
- Keep analytical annotations separate from strategy permission and manual trade decisions.
- Keep every new algorithm under unit, integration, historical-prefix and browser/mobile regression tests.
- No profitability claim without independent, cost-aware evidence.


## B2-H exact-head CI checkpoint — 2026-11-29

Candidate PR #81 head `04671ea4f11865a82d2f7867e0e5fd8d659adae4`.

- B2 application integration workflow `46245029712`: SUCCESS.
- Exact source/inline parity: SUCCESS for B2-A…B2-H and B7.
- B2-A through B2-G existing regression suites: SUCCESS.
- B2-H trendline ray tests: 8/8 PASS.
- Browser integration and mobile layout checks: SUCCESS.
- R2 browser/mobile integration `46245029755`: SUCCESS.
- R2 causal evidence `46245029703` and analytical integration candidate `46245029698`: SUCCESS.

This is automated CI evidence on the integrated candidate. It does not replace owner visual acceptance on iPhone Safari, independent review of the stacked source, historical ray replay, or any claim that the rays predict price direction. PR #81 remains draft and unmerged; `main` is unchanged.
