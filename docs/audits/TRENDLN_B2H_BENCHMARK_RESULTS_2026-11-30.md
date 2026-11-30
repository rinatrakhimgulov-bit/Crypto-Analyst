# B2-H vs trendln benchmark results — 2026-11-30

**Evidence status: exploratory comparison only. Not an accuracy or trading-edge approval.**

## Provenance

- Workflow run: `46358100018`
- Artifact: `trendln-b2h-benchmark-report`, ID `15350740756`
- Benchmark head: `f957d746d03ded463ff7c315ce25b0d55b35ff2b`
- B2-H version in this run: `1.0.0-b2h` (rising-support and falling-resistance candidates only; it does not cover the four-orientation expansion in `1.1.0-b2h`)
- Dataset: pinned Bybit USDT-M archive, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`, ending 2025-12-05
- Series: BTC/ETH × 1H/4H/1D
- Actual evaluated cutoffs: **96 per series, 576 total**
- Each cutoff: 260 candles supplied to the detector; next 20 candles isolated for forward evaluation
- Methods: B2-H; trendln 0.1.18 `NSQUAREDLOGN`, `HOUGHPOINTS`, `HOUGHLINES`
- Method failures: zero for all three trendln methods

**Artifact metadata defect:** its `sample_selection` string says 24 cutoffs per series, but every series record reports 96 evaluated cutoffs and the top-level summary reports 576. The numerical analysis below uses the per-series counts and raw cutoff records, not that stale string.

## Aggregate results

Zero-line cutoffs are retained in the all-cutoff metrics. A cutoff with no admitted lines contributes zero contact and zero close-through yield. This corrects the artifact's original paired comparison, which excluded cutoffs when either method returned no lines.

| Metric | B2-H | NSQUAREDLOGN | HOUGHPOINTS | HOUGHLINES |
|---|---:|---:|---:|---:|
| Line observations | 1,310 | 704 | 805 | 478 |
| Cutoff coverage | 81.4% | 56.1% | 54.7% | 44.4% |
| Cutoffs with ≥1 forward touch | 47.1% | 26.0% | 24.8% | 18.6% |
| Mean contact rate across all cutoffs | 34.3% | 21.6% | 20.5% | 15.7% |
| Mean contact rate when lines exist | 42.1% | 38.5% | 37.5% | 35.4% |
| Cutoffs with ≥1 close-through | 43.1% | 21.9% | 22.2% | 15.6% |
| Mean close-through rate across all cutoffs | 31.5% | 17.8% | 17.9% | 12.9% |
| Close-through before first touch, per line | 8.7% | 6.4% | 8.7% | 7.1% |
| Median 5-bar MFE after first touch | 1.52 ATR | 1.68 ATR | 1.78 ATR | 1.79 ATR |
| Median 5-bar MAE after first touch | 0.50 ATR | 0.50 ATR | 0.48 ATR | 0.52 ATR |
| Median age of rightmost anchor | 18 bars | 30 bars | 35 bars | 48.5 bars |

## Paired cutoff comparison

For each of the 576 identical cutoffs, contact rate was calculated as touched admitted lines divided by admitted lines; a zero-line cutoff was assigned zero. B2-H minus comparator mean differences:

| Comparator | Mean difference | Median | B2-H higher | Comparator higher | Ties | 60-day block-bootstrap 95% interval |
|---|---:|---:|---:|---:|---:|---:|
| NSQUAREDLOGN | +12.70 pp | 0 pp | 173 | 64 | 339 | +9.15 to +16.37 pp |
| HOUGHPOINTS | +13.77 pp | 0 pp | 186 | 64 | 326 | +10.40 to +17.20 pp |
| HOUGHLINES | +18.56 pp | 0 pp | 207 | 49 | 320 | +14.60 to +22.52 pp |

The block bootstrap used 60-day within-series blocks, 10,000 resamples and seed `20261130`. It preserves local temporal clustering within each series, but does not capture cross-symbol or cross-timeframe dependence. Treat the intervals as exploratory, not formal acceptance evidence.

The all-cutoff contact-yield advantage was +21.0 pp versus NSQUAREDLOGN, +22.2 pp versus HOUGHPOINTS and +28.5 pp versus HOUGHLINES. The corresponding cutoff-coverage advantages were +25.4, +26.7 and +37.0 pp.

## Interpretation

1. **B2-H has the strongest coverage and contact yield in this sample.** It produces a usable line set in 81.4% of cutoffs and at least one forward contact in 47.1%, materially more often than the three trendln methods.
2. **The advantage is not simply a higher conditional hit rate.** When a method has lines, B2-H's mean contact rate is 42.1%, compared with 35.4–38.5% for trendln. The larger practical difference comes from B2-H producing lines more often.
3. **B2-H also experiences more later close-throughs.** Its line-level forward close-through rate is 38.4%, versus 27.0–31.8% for trendln. However, close-through before first touch is 8.7%, close to the external methods' 6.4–8.7%. Many B2-H lines therefore receive at least one contact before later breaking. A later break is a lifecycle event, not automatically a false line.
4. **Trendln's first-touch reaction is somewhat stronger.** Its median 5-bar MFE is 1.68–1.79 ATR versus 1.52 ATR for B2-H, with broadly similar MAE. This suggests a possible quality-versus-coverage trade-off, not a clear replacement.
5. **B2-H lines are fresher.** Median rightmost-anchor age is 18 bars, versus 30–48.5 bars for trendln.

## Decision

- Keep B2-H as the primary descriptive trendline/ray candidate generator for now.
- Treat these metrics as a v1.0.0 baseline only. The new falling-support and rising-resistance orientations in v1.1.0 require a fresh historical replay and blinded annotations before their quality can be assessed.
- Do not replace it with a trendln method on this evidence.
- A sensible next research test is to mark independent trendln agreement as a separate confluence/quality annotation, not a hard filter that suppresses B2-H-only lines.
- Preserve explicit ACTIVE, THIRD_TOUCH_CONFIRMED, BROKEN, RECLAIMED and EXPIRED lifecycle states. Do not present every line as durable support or resistance.
- Require blinded manual-ray annotations on the dual-venue 64-chart workbench before any accuracy claim or production weighting change.

## Limitations

- Bybit-only historical archive; no current Binance validation in this comparison.
- Historical B1 admission is a synthetic VALID wrapper, not execution of the live B1 validator.
- The sample is 96 cutoffs per series, not 576 independent observations; cutoffs and markets can be correlated.
- Forward evaluation is geometry/contact analysis, not PnL. It excludes fills, fees, funding, slippage, leverage and execution constraints.
- The benchmark does not establish a trading edge or validate the manual correctness of detected rays.
- The benchmark did not evaluate falling-support or rising-resistance lines; its coverage and contact rates cannot be transferred to B2-H v1.1.0 as a whole.
