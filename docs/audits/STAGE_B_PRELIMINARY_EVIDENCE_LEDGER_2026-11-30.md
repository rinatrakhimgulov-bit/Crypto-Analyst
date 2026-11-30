# Stage B preliminary evidence ledger — 2026-11-30

**Status: Stage B OPEN. This is an evidence ledger, not an acceptance certificate.**  
Candidate base: `feature/technical-vision-integration-2026-11-29`  
Research branch: `research/b2-module-validation-2026-11-30`

## Current module status

| Module | Existing evidence | Current status | Main unresolved gate |
|---|---|---|---|
| B2-A swing extrema | Full BTC/ETH 1H/4H/1D archive replay; causal finality; 18/18 prefix checks across A/B/C | NOT YET VALIDATED | Blinded human pivot labels; precision/recall, missed/false extrema and availability delay |
| B2-B HH/HL/LH/LL | Deterministic sequence tests; full archive execution; ambiguity/supersession handling | NOT YET VALIDATED | Independent sequence annotations and transition error rates |
| B2-C BOS/CHoCH | Full archive execution; close-confirmed events; prefix checks | NOT YET VALIDATED | Independent event labels; false/missed/late break rates; separate forward utility |
| B2-D zones | Dense Bybit baseline exposed 5,098 late exact-membership appearances; candidate v2.1 fix adds membership first-visible provenance and conservative no-backdate projection | NEEDS IMPROVEMENT | Re-run dense Bybit + Binance; verify zero backdated B2-G projections; blind zone annotations and utility |
| B2-E breakout/retest | Deterministic lifecycle tests; dense Bybit baseline in run 46345943410; updated replay scores only after retest confirmation, entering at the next candle close after confirmation availability | NEEDS IMPROVEMENT | Raw breakout-direction forward medians are negative at all 18 series/horizon pairs; inspect corrected post-confirmation score from the rerun; independent event labels still required |
| B2-F MTF confluence | Deterministic tests and one synthetic synchronized 1D/4H/1H fixture per asset | NOT YET VALIDATED | Dense multi-boundary replay; observed provider timestamp spread and stale/missing-feed cases |
| B2-G chart projection | Deterministic tests and one historical projection per asset | NOT YET VALIDATED | Dense projection parity and browser-render correctness at historical cutoffs |
| B7 setup candidates | Deterministic tests; current-source replay now targets separate Bybit/Binance datasets, with 5/10/20-bar outcomes and matched/no-setup EMA20/EMA50 controls; prior B8 study of 2,546 candidates used an older B7 revision | NEEDS IMPROVEMENT / NOT YET VALIDATED | Exact-head CI artifacts; current sampled 160-candle windows at 80-bar stride; unique lifecycle/late-discovery audit; post-availability utility by setup type and regime; blinded setup labels |
| B2-I channels and formations | Standalone engine source and deterministic tests are preserved; removed from active application runtime, Technical Vision, Stage B replay harnesses, blinded review pack and acceptance metrics | DEFERRED | Revisit only after Stage B closes, in a separate research scope with its own causal tests, manual labels and utility assessment |
| B2-H trendlines/rays | v1.0.0 baseline: 18/18 future-pivot prefix checks and 576-cutoff Bybit comparator; v1.1.0 now supports all four orientations: rising/falling support and rising/falling resistance | NEEDS IMPROVEMENT / NOT ACCURACY-VALIDATED | Exact-head v1.1 replay; blinded dual-venue ray annotations and anchor-price deviation; geometry/contact classification; cap/lifetime censoring |
| Market Regime | Deterministic synthetic regime tests; regime is included in sampled Shadow research | NOT YET VALIDATED | Dense full-history classification; blinded regime labels; transition delay and false-flip rates |
| Candle/volume features | Deterministic feature extraction in B7; candle anatomy and 20-bar volume ratio are emitted | NOT YET VALIDATED | Blinded candle-pattern labels; volume anomaly ground truth; incremental utility |

## B2-I geometric patterns — deferred

B2-I v1.0.1 remains preserved in `src/analysis/b2i-chart-pattern-engine.js` with its standalone deterministic test. It is not called by the bundled application, passed into Technical Vision, executed by the Stage B replay harnesses, included in the blinded review workbench, or scored by the Stage B evaluator. It has no role in the current Stage B acceptance decision and cannot affect LONG/SHORT/WAIT.

The existing unit tests remain useful for preserving the module's isolated behavior, but they are not Stage B evidence. Reconsider B2-I only after the current Stage B modules have been independently validated and the application backup is verified. Any future evaluation must be separately scoped and include causal replay, blinded manual labels, parameter sensitivity and an explicit utility assessment.

## B2-H dense historical replay evidence

Source artifact: GitHub Actions run `46259484228`, artifact `b2h-historical-replay-report`.  
Dataset: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`.  
Method: 260-candle rolling windows, stride 1, every available closed candle, 3 policy variants, pivot strengths 2/3/5.

| Series | Snapshots | Unique candidate line pairs | Selected lines | Candidate lines later close-through |
|---|---:|---:|---:|---:|
| BTC 1H | 49,698 | 18,728 | 9,409 | 80.73% |
| BTC 4H | 12,230 | 4,515 | 2,304 | 82.13% |
| BTC 1D | 1,822 | 603 | 322 | 84.74% |
| ETH 1H | 41,188 | 15,292 | 7,745 | 81.89% |
| ETH 4H | 10,102 | 3,734 | 1,888 | 81.15% |
| ETH 1D | 1,467 | 551 | 262 | 77.68% |

All 18 prefix checks passed. Median second-anchor confirmation lag was approximately 3 candles. Median selected-line visibility span ranged from 34 to 43.5 candles depending on series.

**Interpretation:** B2-H is causally stable under the tested prefix conditions and produces substantial candidate geometry. However, roughly 78–85% of candidate lines eventually had a close-through event in this lifecycle accounting. This is not automatically an 80% false-positive rate: lines can be valid descriptive structures that later break. It does show that a line cannot be presented as durable support/resistance without state, age, break and reclaim context. The fixed line cap and rolling-window censoring also limit lifetime interpretation.

**Status decision:** no APPROVED accuracy claim. Keep B2-H as descriptive geometry only, with break/reclaim state visible and no directional trade authority.

## B2-H versus trendln exploratory benchmark
The comparator and the earlier dense replay in this ledger are v1.0.0 evidence only; they do not validate the four-orientation v1.1.0 engine.


See [TRENDLN_B2H_BENCHMARK_RESULTS_2026-11-30.md](TRENDLN_B2H_BENCHMARK_RESULTS_2026-11-30.md). The raw report is workflow run `46358100018`, artifact `15350740756`. It covers 96 cutoffs per series across six Bybit series. B2-H has the strongest coverage/contact yield, while trendln methods have somewhat lower later close-through rates and higher median post-touch MFE. The artifact's paired summary omitted zero-line cutoffs; the linked report recomputes all-cutoff metrics from the raw records. This remains descriptive research, not manual accuracy validation or trading-edge evidence.

## B2-D cluster visibility defect and correction candidate

See [B2D_CLUSTER_VISIBILITY_CORRECTION_2026-11-30.md](B2D_CLUSTER_VISIBILITY_CORRECTION_2026-11-30.md).

The dense Bybit baseline found 5,098 first appearances where exact zone membership appeared after its constituent evidence availability. This was a real cluster-membership visibility defect, not an incorrect pivot timestamp. B2-D v2.1 now reconstructs membership visibility within the current pivot window and B2-G projects zones conservatively from the current cutoff because the input does not contain a complete lifetime history. The exact-membership ID was also strengthened.

The correction is not accepted yet. It requires the updated dense Bybit/Binance replay and independent annotation before B2-D can be approved.

## B2-D/B2-E/B2-F/B2-G dense rerun

The latest research-branch workflow is pending in GitHub Actions. Earlier runs were cancelled when later commits superseded their heads. The final head's run must finish before its reports are treated as evidence. It:
- runs deterministic B2-A/B/C/D/E tests and B2-D membership-split regression tests;
- downloads checksum-verified Binance USD-M archives separately from the pinned Bybit archive;
- replays B2-D/B2-E at every closed-candle cutoff on all six BTC/ETH × 1H/4H/1D series for both data sources;
- scores B2-E after retest confirmation separately from raw breakout outcomes;
- validates B2-F at every common daily boundary and checks B2-G projected IDs against source evidence;
- records synthetic zero provider-time spread and synthetic B1 wrappers as limitations.

The run and artifact are still pending. No new numeric result is published until the final head's workflow passes and its artifact is inspected.

## Shared limitations

1. The pinned Bybit archive ends 2025-12-05; it is not a current-market validation. The Binance USD-M archive is fetched at run time with a rolling target window that overlaps the Bybit period; it is a separate-provider robustness sample, not a temporally independent later holdout.
2. Historical B1 admission is a synthetic VALID wrapper, not execution of the live B1 validator.
3. The archive is third-party data; provider timestamp and exchange-side finality are not independently replayed.
4. Dense repeated cutoffs are temporally dependent. Counts are not independent sample sizes.
5. Forward candle outcomes are descriptive and do not include fills, fees, funding, slippage or execution constraints.
6. Machine hindsight labels cannot substitute for independent ground truth.
7. No module is accepted based only on deterministic tests, causal replay or high event counts.

## Stage B completion rule

Do not start Stage C or AI work. Stage B can close only after each module has a complete evidence report, independent annotation evidence where applicable, a clear practical-utility result, and an explicit acceptance status. If the required annotation or current-provider evidence is unavailable, the module remains NOT YET VALIDATED and Stage B remains open.


## Existing independent validation work already present in repository

Do not duplicate these studies or confuse their scopes:

- PR #97 ([R1–R3 baseline validation](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/97)) contains the production baseline audit, 71,520-snapshot Binance USD-M replay and next-open execution-cost sensitivity. It found the existing production baseline did not establish a stable edge and that EMA200 was a stronger simple comparator in the aggregate. This is a production-baseline study, not validation of B2 feature detectors.
- PR #104 ([Market Regime and blinded RANGE review](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/104)) contains the same-snapshot Market Regime comparison and the R4 blinded manual review pack.
- R4 workbench artifact: workflow run [46282737283](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46282737283), artifact ID `15318523652`. It contains 240 blinded charts: 20 predicted RANGE and 20 predicted non-RANGE per BTC/ETH × 1H/4H/1D series. The separate answer-key artifact is ID `15318862142`; it must remain sealed until manual annotations are frozen.
- The R4 workbench has been downloaded into this working session for owner review. The HTML has local autosave attempts and exports a CSV. No manual labels have yet been supplied, so Market Regime precision/recall/F1 remain unmeasured. B2-I is explicitly deferred from this review.

These PRs are research-only and draft. They do not authorize production decision changes or Stage C.


## B2-D/B2-E dense baseline record

See [B2DE_DENSE_BYBIT_REPLAY_BASELINE_2026-11-30.md](B2DE_DENSE_BYBIT_REPLAY_BASELINE_2026-11-30.md). This is a pinned Bybit-only baseline from run `46345943410`. A separate rerun is in progress to keep Bybit and Binance USD-M datasets physically isolated, add retest-confirmation outcome scoring, and validate B2-F/B2-G on common daily boundaries. A prior mixed-directory run was rejected and is not evidence.


## B2-D v2.1 visibility semantics

The current B2-D/B2-G contract deliberately distinguishes:
- `available_at_ms`: latest availability of the pivots that make up the zone;
- `first_visible_at_ms`: first time the exact membership is reconstructed from pivots inside the current snapshot window;
- `projection_visible_from_ms`: current analysis cutoff, used conservatively because full lifetime membership history is not available in a rolling snapshot.

This means the chart may show the current zone from the present cutoff rather than drawing it backwards across history. That is a deliberate safety limitation, not a claim that the zone itself only became economically relevant at that moment.


## Blinded structure annotation pack

A 64-chart blinded review pack is generated by `tools/stage-b-structure-manual-review-pack.cjs` from separate pinned Bybit USDT-M and checksum-verified Binance USD-M datasets. It covers BTC/ETH × 1H/4H/1D on each venue, with 260 closed candles per chart and no model outputs in the workbench. It collects human swing-high/low indices, structure labels/events, support/resistance intervals, rising-support and falling-resistance ray anchors, trendline state/confidence, and breakout/retest labels. B2-I channel/formation labels are excluded because B2-I is deferred. Venue provenance is included in the exported annotation CSV.

The workflow uploads two separate artifacts:
- `stage-b-structure-manual-review-workbench` — blinded HTML plus per-series source metadata.
- `stage-b-structure-manual-review-answer-key` — B2-A/B/C/D/E/H outputs and provenance; keep sealed until manual annotations are frozen.

The pack generator and HTML script have a CI test. The 64-chart pack is an annotation pilot, not a sufficient statistical sample for module acceptance, and no manual annotations have been supplied yet.

A deterministic annotation evaluator is also included. After a reviewer exports the CSV and the separately stored answer key is intentionally unsealed, run `node tools/evaluate_stage_b_structure_annotations.cjs <answer-key.json> <annotations.csv>`. It scores swing-index precision/recall (±2 bars), structure/event category agreement and event timing, support/resistance interval IoU, B2-H rising-support/falling-resistance ray anchor pairs and line-state labels, and breakout/retest labels. Its report explicitly measures agreement with the engine answer key, not independent ground truth; it cannot by itself approve a module.
