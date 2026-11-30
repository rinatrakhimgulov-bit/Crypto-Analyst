# External Market-Structure Algorithm Research — 2026-11-30

## Purpose

This is a research-only comparison for Stage B. It does not authorize importing, enabling, or replacing any Crypto Analyst algorithm. The current application and `main` branch remain unchanged.

The question is not whether another repository has more indicators. The question is whether its method offers a clearly specified, causal, testable improvement over the existing B2-A/B/C/D/E/F/G/H modules.

## Candidate 1 — kayasolomon/market-structure-engine

Repository: https://github.com/kayasolomon/market-structure-engine

### Method observed

- Williams-style fractal swing detection. A pivot at bar i is confirmed only after k bars to its right have closed (default k=2).
- HH/LH and HL/LL labels compare each confirmed swing with the previous confirmed swing of the same kind.
- BOS/CHoCH is based on a close crossing the latest unbroken confirmed reference swing.
- A reference level is consumed once, so the same level cannot emit repeated breaks.
- The README describes a prefix property: appending future candles must not alter outputs already knowable at a prior prefix.
- Batch and streaming APIs are intended to produce identical output.

### Potential value for Crypto Analyst

- A compact independent reference for B2-A/B/C swing and structure semantics.
- Explicit separation between pivot location and pivot confirmation time.
- Prefix-invariance as a useful metamorphic test, not merely a handful of fixed expected-output fixtures.
- A once-only break-level rule that can be compared against our event de-duplication and lifecycle semantics.

### Limitations / risks

- The repository is small (five commits and no visible adoption signal at the time reviewed); its README claims are not independent validation.
- Strict inequalities discard equal-high/equal-low plateaus. Crypto Analyst must make its own documented choice for ties and clustered extrema.
- A fixed fractal k introduces an explicit detection delay and may be insensitive to volatility/regime changes.
- Simple latest-swing reference logic may not capture nested/internal structure or more selective external swing semantics.

### Disposition

**Useful as an independent semantic and test oracle; not a drop-in replacement.** Reproduce selected test cases and prefix-property tests against Crypto Analyst only after Stage B's current acceptance run is understood.

## Candidate 2 — ednunezg/pytrendline

Repository: https://github.com/ednunezg/pytrendline

### Method observed

- Scans candidate lines between point pairs in an exhaustive search.
- Validates a line by counting price points within a configurable distance tolerance.
- Checks whether a candidate line intersects candle bodies, with a breakout tolerance.
- Optional constraints require endpoints or all points to be pivots.
- The default score rewards low average distance and more points.
- The README explicitly describes the full search as O(N^3), with pivot restrictions as a way to reduce the search.

### Potential value for Crypto Analyst

- A clear candidate-generation baseline to compare against B2-H's anchor-pair and lifecycle approach.
- Explicit separation of candidate generation, point tolerance, body intersection, breakout treatment, and scoring.
- Useful for a controlled offline comparison of support/resistance ray recall versus false-positive burden.

### Limitations / risks

- O(N^3) exhaustive search is unsuitable as an unbounded live-chart routine.
- A line score that exponentially rewards the number of touches can favour dense, overfit lines unless the candidate universe and penalty structure are controlled.
- The source series and pivot selection policy matter: High/Close and Low/Close choices are not interchangeable.
- A static full-window scan is not causal evidence by itself. Each historical cutoff must be replayed as a prefix and line availability must be recorded at the time it first became knowable.
- The project is relatively old; dependency/runtime and maintenance status require separate checks before any implementation decision.

### Disposition

**Research baseline for offline candidate recall only.** Do not import its scoring function or exhaustive scan into the live application. If benchmarked, cap the window, pin the commit, run prefix replay, and compare precision/recall against blinded human ray annotations.

## Candidate 3 — gabrielkoerich/smart-money-concepts

Repository: https://github.com/gabrielkoerich/smart-money-concepts

### Method observed

The TypeScript package advertises:
- swing/internal structure, BOS and CHoCH;
- order blocks and lifecycle/mitigation classifications;
- fair-value gaps;
- equal highs/lows and liquidity grabs;
- premium/discount zones;
- volume/session/order-flow style features and confluence.

It exposes incremental updates and bulk processing. Its README also documents same-timestamp updates to the current candle, which is useful for live feeds but requires care when comparing closed-bar historical results.

### Potential value for Crypto Analyst

- A broad reference for how several price-action concepts can be represented as structured events and lifecycle states.
- Useful vocabulary and candidate test scenarios for liquidity sweeps, equal levels, FVG fill, order-block mitigation and reclaim.
- A possible source of independent fixtures for event sequencing and chart explanation.

### Limitations / risks

- The repository is small (14 commits, five visible stars at review time); breadth of advertised features is not proof of detection quality.
- ICT/SMC concepts often contain discretionary definitions. Each threshold, anchor rule and lifecycle transition must be formalized before it can be tested reproducibly.
- A large confluence score can hide correlated or duplicated evidence. It must not be interpreted as calibrated probability without out-of-sample calibration.
- Same-timestamp candle mutation is appropriate for a forming live bar, but historical evaluation must freeze decisions at candle finality and never score a forming candle as closed.

### Disposition

**Reference catalogue and test-case source only.** Do not import its broad confluence score or enable additional SMC modules during Stage B.

## Cross-candidate conclusions

1. The most reusable idea is not another signal. It is the strict treatment of information availability: pivot time differs from confirmation time; a forming candle differs from a finalized candle; a line's existence differs from the time its evidence becomes available.
2. Prefix invariance should be a standard property test for every historical detector: running on prefix N must equal the corresponding outputs of a longer run that were knowable by N.
3. Candidate generation and candidate acceptance should be measured separately. More detected lines/patterns is not automatically better.
4. Any scoring function must be tested for parameter sensitivity and correlated evidence. More touches, more indicators, or more confirmations can simply overfit.
5. The final arbiter for visual structure accuracy should be blinded human annotations, not agreement with another algorithm.

## Recommended next research tests (not yet implemented)

- Compare B2-A/B/C swing and BOS/CHoCH outputs with the independent fractal/state-machine semantics from Candidate 1 on identical, pinned OHLCV prefixes.
- Compare B2-H candidate-line recall and false-positive burden with a bounded pytrendline-style pair scan on the same prefixes.
- Create separate blinded labels for equal highs/lows, liquidity sweeps, FVG and order-block lifecycle only if the existing Stage B modules are accepted and a later scope explicitly authorizes them.
- Report detection lag, precision, recall, false positives per 1,000 candles, stability across volatility regimes, parameter sensitivity, and venue disagreement. Do not combine venues into a single pooled result.

## Evidence boundary

This document is a source-code/README-level research comparison, not a benchmark result. No candidate code was copied, no new algorithm was added to the application, and no claim of improved trading performance is made. The current Stage B limitations remain in force: synthetic historical B1 wrapper, zero-spread MTF wrapper, no execution costs/fills, and no completed blinded human annotations.

## Sources reviewed

- https://github.com/kayasolomon/market-structure-engine
- https://github.com/ednunezg/pytrendline
- https://github.com/gabrielkoerich/smart-money-concepts
