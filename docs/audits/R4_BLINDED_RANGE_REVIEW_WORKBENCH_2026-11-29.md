# R4 — blinded RANGE review workbench generation

Date: 2026-11-29  
PR: #104  
Workflow: [46282737283](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46282737283) — SUCCESS.

## Delivered

- Added `tools/range-manual-review-pack.cjs`.
- Added unit coverage in `tests/range-manual-review-pack.test.cjs`.
- Added CI generation and separate artifact uploads in `.github/workflows/b2-app-integration.yml`.
- Added protocol in `docs/specs/R4_BLINDED_RANGE_MANUAL_VALIDATION_SPEC_2026-11-29.md`.
- Added local browser autosave attempt and CSV export to the generated workbench.

## Sample design

- 240 snapshots total.
- BTCUSDT and ETHUSDT on 1H, 4H and 1D.
- For each of six series: 20 snapshots predicted RANGE and 20 predicted non-RANGE.
- Deterministic hash-ranked sample selection and shuffled blinded chart order.
- Model labels and sample strata are not embedded in the review workbench.
- The answer key is uploaded as a separate artifact.
- Each chart includes 120 closed candles ending at the exact prediction snapshot. The generator verifies the prediction cutoff equals candle open + timeframe duration + 500 ms.
- The six pinned OHLCV CSV files are SHA-256 checked against the R3 report before chart generation. Integrity checks reject invalid rows, duplicates, gaps and off-grid timestamps.

## CI evidence

The consolidated B2 application integration workflow and analytical validation job both completed successfully in run 46282737283. The analytical job passed:
- R1 baseline diagnostic and production-engine parity tests.
- R2 rolling-window causal replay and report checks.
- R3 same-snapshot Market Regime replay and report checks.
- R4 blinded workbench unit tests.
- R4 workbench generation and artifact upload.

Artifacts:
- `range-manual-review-workbench` — artifact ID `15318523652`.
- `range-manual-review-answer-key` — artifact ID `15318862142`.
- `analytical-validation-r1-r2-r3` — artifact ID `15318921704`.

The workbench and answer key expire on 2026-12-29 unless downloaded or regenerated.

## What this does and does not prove

This confirms the review pack is reproducibly generated from the pinned source data, the chart windows are cutoff-safe, and the blind sample is constructed. It does **not** establish that the 1,482 R3 RANGE labels are correct. No manual chart annotations, precision, recall or F1 results exist yet.

The next gate is to review and freeze all 240 annotations before opening the separate answer key. Do not tune the RANGE thresholds on these same examples and then present the same examples as independent validation.
