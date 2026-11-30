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
| B2-D zones | Deterministic tests; previous sampled-window replay; new dense 1-candle-step replay is running in Actions | NOT YET VALIDATED | Inspect dense report; blind level/zone labels; zone hold/break utility |
| B2-E breakout/retest | Deterministic lifecycle tests; dense Bybit baseline in run 46345943410 | NEEDS IMPROVEMENT | Raw breakout-direction forward medians are negative at all 18 series/horizon pairs; score returns after successful/failed retest confirmation; independent event labels still required |
| B2-F MTF confluence | Deterministic tests and one synthetic synchronized 1D/4H/1H fixture per asset | NOT YET VALIDATED | Dense multi-boundary replay; observed provider timestamp spread and stale/missing-feed cases |
| B2-G chart projection | Deterministic tests and one historical projection per asset | NOT YET VALIDATED | Dense projection parity and browser-render correctness at historical cutoffs |
| B2-H trendlines/rays | Dense rolling replay across all six BTC/ETH series; 18/18 future-pivot prefix checks | NEEDS IMPROVEMENT / NOT ACCURACY-VALIDATED | Blinded manual-ray annotations; geometry deviation and contact classification; cap/lifetime censoring |
| Market Regime | Deterministic synthetic regime tests; regime is included in sampled Shadow research | NOT YET VALIDATED | Dense full-history classification; blinded regime labels; transition delay and false-flip rates |
| Candle/volume features | Deterministic feature extraction in B7; candle anatomy and 20-bar volume ratio are emitted | NOT YET VALIDATED | Blinded candle-pattern labels; volume anomaly ground truth; incremental utility |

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

## B2-D/B2-E dense replay currently in progress

GitHub Actions run: `46345943410`.  
The run has already passed:
- dense replay scoring helper tests;
- B2-A deterministic tests;
- B2-B deterministic tests;
- B2-C deterministic tests;
- B2-D deterministic tests;
- B2-E deterministic tests.

The full six-series dense replay has not yet finished. No numerical B2-D/B2-E result is published here until its artifact is uploaded and independently inspected.

## Shared limitations

1. The pinned Bybit archive ends 2025-12-05; it is not a current-market validation.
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
- The R4 workbench has been downloaded into this working session for owner review. The HTML has local autosave attempts and exports a CSV. No manual labels have yet been supplied, so Market Regime precision/recall/F1 remain unmeasured.

These PRs are research-only and draft. They do not authorize production decision changes or Stage C.


## B2-D/B2-E dense baseline record

See [B2DE_DENSE_BYBIT_REPLAY_BASELINE_2026-11-30.md](B2DE_DENSE_BYBIT_REPLAY_BASELINE_2026-11-30.md). This is a pinned Bybit-only baseline from run `46345943410`. A separate rerun is in progress to keep Bybit and Binance USD-M datasets physically isolated, add retest-confirmation outcome scoring, and validate B2-F/B2-G on common daily boundaries. A prior mixed-directory run was rejected and is not evidence.
