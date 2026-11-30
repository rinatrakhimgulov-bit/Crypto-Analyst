# External Candidate Audit 03 — trendln methods and benchmark choice
**Date:** 2026-11-30  
**Branch:** `research/external-algorithm-benchmark-2026-11-30`  
**Scope:** source-level review of GregoryMorse/trendln. No production code changed.

## 1. Repository and license

- Repository: [GregoryMorse/trendln](https://github.com/GregoryMorse/trendln)
- License: MIT (LICENSE inspected).
- The repository contains multiple extrema methods and multiple line-search methods, including pair/triple-point fitting, slope grouping and Hough-transform approaches.
- The package accepts Low/High OHLC series and has an explicit API for support/resistance calculations.

This is a more useful independent benchmark than comparing only two implementations of the same exhaustive point-pair strategy.

## 2. Extrema algorithms inspected

The source exposes:
- `METHOD_NAIVE`: centered rolling window of 3 samples. The middle sample is marked only after its right neighbor exists. It is not available at the visual pivot candle.
- `METHOD_NAIVECONSEC`: collapses consecutive equal values before applying a centered window. This may help flat/equal-high/equal-low plateaus, but availability must still wait for right-side confirmation.
- `METHOD_NUMDIFF`: numerical first/second derivatives. The derivative sign/curvature test uses adjacent derivative samples and therefore needs careful end-of-prefix treatment. Do not treat the latest derivative extrema as final without a confirmation rule.
- Optional `include_edge` can promote first/last samples if they are greater/less than their sole neighbor. The last sample is necessarily provisional and must not be used as a confirmed pivot at the cutoff.

**Causality rule:** all candidate extrema must be timestamped at the first candle close when the method can confirm them. For the centered three-sample method, a pivot at index i cannot be known before index i+1 closes. The adapter must preserve both pivot source index and availability index.

## 3. Trendline search algorithms inspected

The source exposes:
- `METHOD_NCUBED`: brute-force three-point combinations.
- `METHOD_NSQUREDLOGN`: sort candidate slopes from each origin and group similar/collinear points.
- `METHOD_HOUGHPOINTS`: Hough transform over price-point coordinates.
- `METHOD_HOUGHLINES`: image-based Hough line detection.
- `METHOD_PROBHOUGH`: probabilistic Hough line detection.

The source itself explains the geometric distinction: a line through two points is only a candidate; three or more aligned pivots are needed for a tested trendline. It fits lines and computes fit error on the selected points.

### Why this candidate matters for B2-H

B2-H currently constructs lines from pairs of already confirmed causal B2-A/B2-B pivots, then separately validates later contact episodes and line breaks. trendln offers an independent way to discover candidate collinear groups, especially through Hough methods, which may find line families that a pair-anchored candidate search ranks differently.

A fair benchmark should test:
1. whether Hough methods find useful line candidates missed by B2-H;
2. whether the candidate is stable across adjacent cutoffs;
3. whether the line has independent touch episodes rather than a cluster of adjacent candles;
4. whether the candidate's fit is robust to wicks, gaps and volatility changes;
5. the false-line count and runtime at 100, 250, 500 and 1,000 candle prefixes.

### Important limitations

- The default extrema methods use centered/neighbor-aware detection. Their visual pivot index is not their availability time.
- The Hough image methods quantize the price axis and use a configurable `hough_scale`; quantization sensitivity must be measured across instruments with different prices and volatility.
- The line-fit error is not automatically ATR-normalized. The adapter should normalize price residuals by ATR at the cutoff or by a documented volatility estimate.
- Hough output is batch output. Re-run each prefix; never take a line fitted on a completed historical chart and pretend it existed earlier.
- A geometrically straight line is not automatically a meaningful support/resistance zone or a trading signal.

**Decision: STRONG_OFFLINE_BENCHMARK_CANDIDATE.** Compare `METHOD_NSQUREDLOGN` and `METHOD_HOUGHPOINTS` first. Keep `METHOD_NCUBED` as a small-fixture correctness reference, not a live algorithm.

## 4. Recommended first comparison matrix

| Current baseline | External comparator | Primary question |
|---|---|---|
| B2-A/B2-B confirmed pivots | trendln `METHOD_NAIVE`, `METHOD_NAIVECONSEC`, `METHOD_NUMDIFF` | Which pivot definitions are stable and causally available? |
| B2-H pair-anchored line candidates | trendln `METHOD_NSQUREDLOGN` | Does slope grouping find better multi-touch lines? |
| B2-H candidate geometry | trendln `METHOD_HOUGHPOINTS` | Does Hough detection find meaningful line families missed by anchor pairing? |
| B2-H runtime | trendln methods at multiple prefix sizes | Is any quality gain computationally practical? |

## 5. Benchmark scoring: do not use one opaque composite score

Report each dimension separately:
- confirmed-pivot precision/recall against hand-labelled synthetic ground truth;
- pivot availability delay in bars;
- line count per side and duplicate ratio;
- independent touch episodes;
- median and maximum ATR-normalized residual;
- wick-only and body-crossing violations;
- first close-confirmed break time and detection delay;
- line survival/stability across prefixes;
- runtime and memory.

Only after the individual metrics are understood should a weighted score be considered. Weights must be frozen before holdout evaluation.

## 6. Next implementation step

Build a research-only JavaScript adapter/harness (not a production engine) that consumes the same canonical candle prefix and emits normalized candidate events. For Python-only libraries, either:
- implement the published method independently in a small JS research adapter, with the original algorithm and license referenced; or
- run a pinned offline Python benchmark outside the browser and export normalized result fixtures.

The first practical fixture set should include rising/falling trend, horizontal range, equal-high/low plateaus, choppy trend, wick-only contacts, body-crossing line, gap, false breakout and a prefix ending on an apparent extreme.

**No measured performance claim is made yet.** The current repository does not expose a pinned representative OHLCV replay dataset in the research branch, so the next valid step is to build deterministic fixtures and a prefix-replay adapter before claiming that any external algorithm is better.
