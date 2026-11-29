# B2-H Causal Trendline and Ray Geometry Specification

Date: 2026-11-29  
Status: implementation candidate, not production-approved  
Module: `src/analysis/b2h-trendline-engine.js`

## Purpose and boundary

B2-H derives chart geometry from causally available B2-A swing pivots and B2-B sequence history. It is read-only. It does not issue LONG/SHORT/WAIT, assign a win probability, recommend entries, or claim a trading edge. It must not be connected to B7 or the decision engine until separate chronological holdout research justifies that step.

The first supported geometries are:
- Rising support rays from two accepted swing-low anchors.
- Falling resistance rays from two accepted swing-high anchors.

Parallel channels, manually drawn rays/levels/ranges, and geometric formations are separate future scopes.

## Current implementation checkpoint — 2026-11-29

- Implemented: standalone causal rising-support/falling-resistance ray engine, embedded single-file parity, chart layer toggle, causal anchor/ray rendering and Structure summary.
- Standalone fixture suite: 33/33 PASS in isolated V8 execution. Exact-current-head GitHub Actions and the latest every-candle historical artifact remain acceptance gates.
- Historical replay: BTCUSDT/ETHUSDT, 1h/4h/1d, every closed candle, 260-bar rolling window, prefix future-pivot injection and sensitivity for policy, pivot strength, contact episodes and line cap. Archive B1 admission is synthetic; results are descriptive only.
- Not implemented yet: parallel channels, manual drawing tools, geometric formations, expanded candle/volume analysis and hidden-future historical mode.
- B2-H must remain disconnected from B7 and LONG/SHORT/WAIT.

## Admission contract

The engine requires a valid B1 quality report and matching B1/B2-A/B2-B contract, policy, symbol, timeframe, snapshot and analysis-cutoff identities. It fails closed for:
- missing or mismatched upstream results;
- invalid snapshot/provider-time contract;
- forming, unfinalized, malformed, off-grid, gapped or overlapping candles;
- B2-A pivot provenance or source-price mismatch;
- pivots unavailable after the analysis cutoff;
- B2-B raw pivot set or sequence-history mismatch.

Only closed candles and pivots available by the analysis cutoff can influence geometry or events. A pivot's availability is its confirmation time plus the configured finality safety lag.

## Geometry

Each candidate is a ray, not an infinite line:
- Price equation: `price(index) = anchor_price_1 + slope_per_bar * (index - anchor_index_1)`.
- The ray origin is the second anchor index.
- Candidate availability is the later availability timestamp of its two anchors.
- Slope is also normalized by ATR at the second anchor.
- Anchor separation, maximum anchor age and maximum ATR-normalized slope are policy controlled.

Candidates are rejected when an intervening candle closes beyond the ray by the configured ATR break buffer. The engine records intervening touch candles and independent touch episodes. Consecutive candles in one contact cluster count as one episode, not multiple independent confirmations. The minimum episode requirement is configurable.

Candidate ranking prioritizes independent intervening touch episodes, then touch count, normalized clearance and recency. A deterministic per-side cap limits selected lines. All accepted candidates receive lifecycle evaluation before display selection. Candidate generation, candidate lifecycle, and selected-line visibility are kept distinct.

## Lifecycle evidence

After the second anchor becomes available, closed candles can produce:
- `NEAR_LINE`: approach without intersection;
- `WICK_TOUCH`: wick intersects the tolerance band while the body stays clear;
- `LINE_CONTACT`: price range intersects the band in a non-wick-only contact;
- `CLOSE_HOLD`: a contact candle closes on the supported side;
- `CLOSE_THROUGH` and `INVALIDATED`: a close crosses the configured ATR buffer;
- `RECLAIM`: price later closes back beyond the ray's reclaim buffer;
- `THIRD_TOUCH_CONFIRMED`: third independent contact episode;
- `EXPIRED`: configured maximum ray lifetime elapsed.

These are descriptive chart events, not standalone trade signals. A reclaimed ray can be broken again; that transition is retained as a separate event/state. Under the current baseline policy, at least one independent inter-anchor contact episode is required, so two anchors plus that episode produce THIRD_TOUCH_CONFIRMED at the ray's availability time; later post-anchor contacts are counted separately.

## Validation

The standalone contract suite currently contains 33 deterministic fixture tests. It covers both ray directions, exact geometry and ATR normalization, anchor availability, prefix causality, deterministic ranking/caps, inter-anchor violations and touch episodes, contact/wick/near semantics, close-through/reclaim, expiry, B1/B2 identity/provenance, future cutoffs, candle gaps and immutability.

Historical research is configured to replay BTCUSDT and ETHUSDT on 1h, 4h and 1d data, compare pivot strengths and three geometry policy variants, run a 260-candle rolling window at every closed candle, evaluate lifecycle for selected and unselected candidates, measure candidate/selection lag and line lifecycle, test full-output 25/50/75% prefix invariance with future B2B sequence records injected, and vary pivot strength, geometry policy, minimum independent inter-anchor touch requirement (0/1/2), and display cap (2/4/8 per side).

## Historical-data limitations

The replay uses a pinned third-party archive of Bybit perpetual OHLCV files (`mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`). It is not a live Bybit capture. The existing replay harness constructs a synthetic B1 quality wrapper around the archived rows. Therefore results can test reproducibility, geometry behavior, causal prefix invariance and parameter sensitivity, but cannot establish live-feed quality, out-of-sample predictive value, profitability, win rate, expectancy or optimal parameters.

No parameter may be promoted from descriptive replay alone. Any later strategy evaluation requires a strictly chronological train/validation/holdout split, realistic fees/slippage/funding, no overlapping-lookahead leakage, and a baseline comparison.

## Acceptance gates

1. Exact-head standalone and application/browser CI pass.
2. All six historical series complete with zero failed prefix-invariance checks.
3. Historical integrity checks pass for every pinned data file.
4. Results are reviewed for line frequency, independent contacts, invalidations, expiry, candidate/selection delay and policy sensitivity. Excessive line density or sparse/noisy contact evidence is a reason to revise or reject the policy.
5. The module remains diagnostic until separate holdout evaluation.
6. The module is already embedded in the single-file app behind a diagnostic chart layer. Only after these gates and explicit owner review may PR #85 be merged. No production promotion or connection to LONG/SHORT/WAIT is implied.
