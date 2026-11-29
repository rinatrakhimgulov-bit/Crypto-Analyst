# B2-H — Trendline, Ray and Channel Geometry Engine

**Дата:** 2026-11-29  
**Статус:** umbrella roadmap for B2-H ray/channel geometry. Ray implementation details and acceptance criteria are authoritative in `B2H_TRENDLINE_RAY_GEOMETRY_SPEC_2026-11-29.md`. B2-H ray v1 is implemented; exact-head historical replay and browser CI are being verified. Parallel channels remain deferred.  
**Dependency:** existing B1 canonical snapshot + B2-A causal pivots + B2-B swing sequence. B2-C structure and B2-G projection may be consumed as optional context, but B2-H must not depend on B7/Shadow/R2 or create a trade decision.

## 1. Purpose

Add the missing technical chart-reading capability: reproducibly identify candidate rising/falling trendlines and rays from confirmed swing pivots, evaluate later contacts and breaks, and subsequently derive parallel channels. The engine describes geometry and observed price interaction. It does not forecast price, emit LONG/SHORT, rank trade profitability or place orders.

## 2. Inputs and causal admission

Required:
- exact B1 canonical snapshot and VALID quality report;
- one selected timeframe and explicit `analysis_as_of_ms`;
- exact B2-A result and B2-B sequence result, including raw pivot evidence, sequence status and availability timestamps;
- versioned policy containing pivot-pair limits, minimum anchor separation, max anchor age, slope bounds, touch tolerance and break buffer;
- ATR derived only from closed candles in the same canonical snapshot, or an explicitly versioned tick-size/price tolerance source.

The engine must reject mismatched snapshot/symbol/timeframe/engine/policy identities, invalid or future timestamps, non-monotonic availability, forming-candle overlap, gaps and non-VALID B1/B2 inputs. It must be pure and deterministic.

## 3. Line geometry

Represent each line in candle-index or timestamp coordinates with a stable equation:

`price(i) = anchor_price_1 + slope_per_bar * (i - anchor_index_1)`

Persist:
- line ID and type;
- direction/role (rising support or falling resistance);
- both anchor pivot IDs and source timestamps;
- anchor prices, slope and equation version;
- `available_at_ms = max(anchor_1.available_at_ms, anchor_2.available_at_ms)`;
- policy version, input snapshot ID and timeframe;
- current lifecycle state and reason.

Initial candidates:
- rising support: two confirmed swing lows in source-time order with the later low higher than the earlier low;
- falling resistance: two confirmed swing highs in source-time order with the later high lower than the earlier high.

Do not form a line from two points whose ordering or pivot provenance is ambiguous. Do not use a future-confirmed pivot before its availability time. The source anchors can be drawn at their original chart locations only after the second anchor makes the line knowable.

## 4. Candidate control and deterministic selection

Avoid generating every possible pair without bounds. The initial policy must cap:
- maximum eligible recent pivots per side;
- minimum bars between anchors;
- maximum anchor age in bars;
- maximum absolute slope normalized by ATR/price;
- maximum active candidate lines per side.

Pair generation, tie-breaking, IDs and ranking must be deterministic and symmetric for bullish/bearish cases. Keep raw candidate evidence; do not silently discard alternatives. A line ranking may summarize geometry and contact evidence, but must not be labelled probability or predictive strength.

## 5. Contact and confirmation lifecycle

Separate these events:
- **NEAR_LINE:** candle range approaches within the configured tolerance;
- **WICK_TOUCH:** wick intersects the line tolerance band without the candle body crossing the band;
- **LINE_CONTACT:** candle body/range intersects the band (not a wick-only touch);
- **CLOSE_HOLD:** candle closes on the expected side;
- **CLOSE_THROUGH:** closed candle crosses the line by the configured buffer;
- **RECLAIM:** after a close-through, a later closed candle returns to the expected side;
- **EXPIRED / INVALIDATED:** age, structure or policy invalidation condition is reached.

A third independent contact may upgrade a candidate line to a multi-touch line, but must not imply a guaranteed reaction. Current baseline policy requires at least one independent inter-anchor contact episode; together with the two anchors this makes the line THIRD_TOUCH_CONFIRMED at its availability time. Later post-anchor contacts are counted separately. Count independent touch episodes, not consecutive candles sitting inside one tolerance band. Every transition records source candle, close/availability time, distance to line in price and ATR units, and the line version used at that time.

Wick-only penetration and close-through must remain distinct. The initial version must not call every wick a breakout or every line touch a reversal.

## 6. Ray and channel rules

A ray is a line extended forward from its second confirmed anchor, available no earlier than that anchor's availability. Its historical anchor segment may be drawn for geometry only after the line becomes available and must be visually distinguishable from the forward projection.

A channel is deferred until a deterministic parallel-boundary rule is frozen. Candidate options to compare:
- parallel offset from a confirmed opposite-side pivot;
- robust envelope around confirmed swing points;
- ATR-normalized width.

Do not choose the option based on the best historical return. First compare reproducibility, false contacts, visual agreement and stability across symbols/timeframes. Keep channel boundaries provisional until independently validated.

## 7. Chart projection and UI

The chart projection must keep:
- anchor/source time;
- line available time;
- current visible-from time;
- contact and break event availability;
- invalidation/expiry state.

In historical replay, a line must not exist before its second anchor is available. In the current chart, the source segment and forward ray must be visually distinguishable. A detail panel must expose both anchors, slope, normalized slope, touch history, last confirmation and invalidation reason.

Layer controls should allow trendlines, rays and channels to be toggled independently. The renderer must not recalculate line geometry.

## 8. Mandatory tests

1. Exact line equation and slope for rising and falling fixtures.
2. Later pivot is not used before its `available_at_ms`.
3. Line availability equals the later of its two anchor availability times.
4. Prefix invariance: appending future candles cannot alter already available line outputs.
5. Forming candle changes do not affect output.
6. Invalid/mismatched B1/B2 snapshot and policy identity fails closed.
7. Duplicate, same-candle ambiguous and superseded pivots follow explicit admission rules.
8. Minimum anchor separation and maximum age boundaries.
9. Slope/ATR normalization and zero/invalid ATR handling.
10. Wick touch vs close-through distinction.
11. Consecutive candles in one touch episode are not counted as independent contacts.
12. Third-contact confirmation occurs only after its candle finality.
13. Reclaim and invalidation are timestamped causally.
14. Candidate caps and deterministic tie-breaks are stable.
15. Bullish/bearish symmetry.
16. Historical as-of replay never renders a line before availability.
17. Browser chart tests verify source segment, forward ray, labels and mobile readability.
18. Source/inline parity if the module is embedded in the single-file application.
19. B2A pivot source candle, confirmation candle and availability timestamp must match the admitted snapshot exactly.
20. Full prefix output parity includes selected lines, all candidates, lifecycle events and diagnostics when future B2B sequence records are injected.

## 9. Research acceptance

Before any line/ channel evidence is used by B7 or a strategy:
- compare automatic anchors with manually annotated BTC/ETH chart segments;
- report anchor disagreement, missed lines, false contacts and stability by timeframe;
- replay every closed candle with causal availability;
- evaluate reactions after contact and close-through across multiple horizons and regimes;
- preserve failed and ambiguous cases;
- reserve a chronological holdout;
- do not optimize slope/tolerance on the holdout;
- include fees/slippage/funding only when converting the geometric evidence into a trade simulation.

**Definition of done:** the engine produces reproducible, causal lines/rays and lifecycle events; the chart displays when each line became knowable; historical replay has no look-ahead; no profitability claim is made.


## 10. Implementation status — 2026-11-29

Implemented in PR #85:
- Source module: `src/analysis/b2h-trendline-engine.js` (engine version `1.0.0-b2h`).
- Embedded module in `CryptoAnalyst_StageA_S6_updated.html` with exact source/inline parity test.
- B2-H runs after B2-A/B2-B admission and remains read-only. A B2-H block does not block B2-C…G, B7 or LONG/SHORT/WAIT.
- Chart layer: `trendlines`, disabled in Clean mode and enabled in Structure/Full modes. Dotted source segment and forward ray are drawn separately; ray stops at close-through or expiry.
- Structure panel shows B2-H candidate and selected-line counts and lifecycle summary.
- Baseline candidate gate requires zero inter-anchor close violations and at least one independent inter-anchor contact episode. ATR is cached once per candle for replay performance.
- All candidate lines receive lifecycle evaluation before the display cap is applied. Display selection is deterministic and separately capped per side.
- Standalone contract suite currently contains 33 checks and passes in the isolated V8 harness. Exact-head GitHub Actions verification is still required.

Historical validation:
- Dataset: third-party archived Bybit linear-perpetual OHLCV for BTCUSDT and ETHUSDT, 1H/4H/1D; this is not a live Bybit capture.
- Replay harness: every closed candle, 260-candle rolling window; three prefix cutoffs with future B2B sequence records injected.
- Historical B1 quality admission in the replay harness is synthetic, consistent with the existing B2 replay infrastructure.
- Report includes pivot-strength, contact-threshold, policy and line-cap sensitivity. Geometry/lifecycle statistics are descriptive only.
- Manual chart annotation agreement, chronological holdout assessment, and live Safari visual confirmation remain outstanding.

Not implemented in this PR:
- Parallel channel engine and channel renderer.
- Manual ray, horizontal-level and range drawing tools.
- Geometric formations and expanded candle/volume analysis.
- Historical replay UI with future candles hidden.
