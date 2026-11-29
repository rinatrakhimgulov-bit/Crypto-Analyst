# R4 — blinded manual validation of local RANGE classification

Date: 2026-11-29
Status: review workbench generator implemented in draft PR; chart-level human annotations pending.

## Objective

Measure whether Market Regime policy v2's `LOCAL_CONSOLIDATION_V2` labels correspond to visually defensible local consolidations, and whether the detector misses consolidations it labelled as non-RANGE. This is a label-quality audit, not a profitability test.

## Sampling

- 240 snapshots across BTCUSDT and ETHUSDT on 1H, 4H and 1D.
- Per series: 20 snapshots predicted RANGE and 20 predicted non-RANGE.
- Deterministic hash-ranked sampling within each stratum.
- Blinded sample IDs and shuffled order; the model label and sampling stratum are kept in a separate answer-key artifact.
- Each chart contains the 120 closed candles ending at the exact prediction snapshot. No candle after the analysis cutoff is embedded.
- Each source CSV is pinned to commit `9ca04178df06ce649f00779a49e11094fe5b1c70` and SHA-256 checked against the R3 report before chart generation.

## Annotation labels

- `RANGE`: repeated reactions near two relatively stable boundaries without sustained directional progression.
- `TREND_UP`: higher swing highs and higher swing lows / sustained upward displacement.
- `TREND_DOWN`: lower swing highs and lower swing lows / sustained downward displacement.
- `TRANSITION`: changing regime or mixed evidence without stable containment or directional structure.
- `UNCLEAR`: insufficient or ambiguous evidence.

Reviewers record confidence (1–5), reviewer identity and supporting chart evidence. The workbench exports a CSV of manual annotations. The answer key is a separate artifact and must remain unopened until annotations are frozen.

## Scoring

After unblinding, calculate a RANGE-vs-not-RANGE confusion matrix, precision, recall, F1 and confidence intervals. Report all six series separately and pooled results with stratum-aware weights. The sample is balanced by predicted class and series; raw balanced-sample precision is not a population precision estimate without weighting. Report UNCLEAR separately and perform sensitivity analysis.

## Causal and anti-bias controls

- Only closed candles up to the snapshot cutoff are included.
- The prediction's `analysis_as_of_ms` must equal candle open + timeframe duration + 500 ms.
- The pinned OHLCV CSV hash must match the R3 report.
- The manual chart label is entered before the answer key is opened.
- Do not tune policy thresholds on this sample and then report the same sample as validation.

## Limitations

This review set is sampled from the 2020–2025 Bybit archive ending 2025-12-05. It does not constitute a 2026 holdout. The chart review is still pending; generation of the workbench does not establish accuracy. A separate independent later-data test and realistic trade-path simulation remain mandatory before production wiring.
