# Analytical Core Remediation Plan
Date: 2026-11-29
Status: active audit and R1 implementation candidate
Base: `main` at `fa73f857a0bbfeb1cb88ed6501069aa62e30dff2`
Production impact: none until explicit merge and deployment approval.

## Executive conclusion

The historical experiments exposed real weaknesses, but they do not justify tuning thresholds or connecting every research module to production. The main defect is architectural: the visible analytical context and the logic that produces the app's primary LONG/SHORT/WAIT decision are not the same system.

The current production decision is a narrow EMA20/EMA50/volume conjunction. The repository has causal structure, regime, impulse, setup, shadow-context and entry-readiness engines, but most are research-only and are not part of that decision path. The first remediation is to make the current baseline fully observable, then assemble and validate a single causal pipeline.

## Confirmed findings

### 1. Production decision path

The current `main` `BasicAnalyticsEngine.analyze()`:
- requires close above/below EMA20, EMA20 slope in the same direction, EMA20 above/below EMA50, and volume ratio at least 1.0;
- calculates EMA200 but does not use it in the directional rule;
- calculates nearest swing high/low but does not use those levels as target, room-to-level or risk constraints;
- does not use market regime, B2 structure, S/R zones, BOS/CHoCH, breakout/retest, impulse or B7 setup evidence in the LONG/SHORT/WAIT rule;
- returns WAIT for multiple materially different conditions, without a complete machine-readable explanation.

This is a confirmed source-level limitation, not a claim that EMA indicators are useless.

### 2. Directional Probability v0.1 did not establish an edge

The 2024 BTCUSDT blind test was research-only. Holdout results:

| Horizon | Model accuracy / balanced accuracy | Majority baseline | EMA50/EMA200 baseline |
|---|---:|---:|---:|
| 5 bars | 39.82% / 38.70% | 33.48% / 33.33% | 26.70% / 27.43% |
| 10 bars | 32.58% / 28.55% | 40.72% / 33.33% | 35.75% / 32.84% |
| 20 bars | 43.18% / 31.90% | 46.82% / 33.33% | 40.91% / 33.26% |

The model showed an UP bias and unresolved probability calibration. It did not consistently beat the simple baselines. Do not promote this version. July-December 2024 is no longer an untouched holdout and must not be used to tune this model.

### 3. Shadow and Entry Readiness evidence is sparse

The dense Entry Readiness replay reported 7,530 snapshots and 38,039 candidate appearances, but only 68 ALIGNED appearances and zero manual-review candidates. All 68 lacked a selected same-timeframe opposing zone. The sensitivity diagnostic did not rerun the complete B2-D state machine. Available structural room/risk observations were generally poor or too small to support threshold promotion.

The impulse sensitivity experiment showed that relaxed policies increased ALIGNED counts without demonstrating better forward outcomes. Keep the existing baseline policy until a new experiment proves otherwise.

### 4. B2 structure is not the same as a validated strategy

The B6 audit found B2-A through B2-G internally consistent under their declared causal contracts and deterministic tests. It did not establish predictive edge or profitability. B2-F multi-timeframe confluence remains unsuitable as a hard directional gate until live provider-time spread is measured.

### 5. Statistical-validation backlog

The independent B8 review identified blockers that must be resolved before statistical claims:
- outcome windows can cross chronological TRAIN/VALIDATION/TEST boundaries;
- sparse sampled windows can miss events between samples;
- ordinary Wilson intervals do not account for clustered/overlapping market observations; block/episode-aware uncertainty is required;
- journal snapshots alone do not provide a complete future outcome path;
- fees, slippage and funding cannot be silently treated as zero.

These findings must be addressed in the validation framework before interpreting setup statistics as reliable evidence.

### 6. Branch/dependency integrity

The open PR stack contains many draft branches with different base commits. PR #64 is stacked on PR #62; PR #65 is based on the PR #64 research branch. Other analytical PRs have their own dependency chains. They must not be merged as if they were a single tested release. PR #24 (B4 live-data hardening) remains open and unmerged, so its fixes are not in `main`.

## Remediation sequence

### R1 — baseline diagnostics (current branch)
- Preserve the exact legacy decision conditions and outputs.
- Add a versioned, read-only diagnostic object to every analysis result.
- Report each LONG/SHORT condition as PASS, FAIL or UNAVAILABLE.
- Distinguish data-quality blocking, insufficient history, missing indicators and a genuine failure to meet the legacy trigger.
- Explicitly expose indicators and market context that are computed but not used by the legacy decision.
- Add deterministic tests and exact source parity between the standalone module and embedded application copy.

R1 must not change any LONG/SHORT/WAIT decision.

### R2 — coherent causal evidence pipeline
- Define one canonical snapshot, symbol, timeframe and analysis cutoff.
- Validate scope, policy version, provenance and availability time at every module boundary.
- Connect B1 quality, B2 structure/zones/breakouts, regime, impulse and B7 setup evidence through a versioned adapter.
- Distinguish unavailable evidence from evidence that actively conflicts.
- Keep B2-F out of hard gating until live provider-time spread is calibrated.
- Deduplicate repeated candidate appearances into stable unique events.

### R3 — separate market direction from entry readiness
Produce independent outputs:
- Directional Assessment: UP / DOWN / NEUTRAL, defined horizon, evidence, conflicts, data quality and uncertainty.
- Entry Readiness: READY / WAIT / INVALIDATED, setup identity, confirmation, invalidation and structural room/risk.

A WAIT for entry must not erase a meaningful directional assessment. Do not display calibrated percentages until calibration and uncertainty are demonstrated.

### R4 — repair validation methodology
- Purge outcomes crossing chronological split boundaries.
- Use dense causal scans and stable event IDs; report appearances separately from unique events.
- Use non-overlapping horizons or dependence-aware block/episode bootstrap.
- Report sample size and independent block count.
- Compare with majority, EMA and simple regime baselines.
- Keep directional classification separate from net trade PnL.
- For PnL, include execution timing, fees, spread, slippage, funding, sizing and liquidation constraints.

### R5 — independent historical verification
Before selecting the next holdout, audit every archive and replay artifact to identify which periods, symbols and timeframes have already influenced feature or threshold choices. Do not label 2025 or 2026 as untouched without this provenance check: prior B2 and Shadow replays already used historical data from those periods.

Freeze the code, feature set, policies, labels, horizons and scoring protocol before opening a genuinely unused period or a pre-registered prospective walk-forward window. If no clean historical slice remains, use future data or a genuinely unseen market series.

### R6 — production integration gate
Only after R2-R5 pass:
- integrate the selected version into the app's decision path;
- test browser/mobile rendering and live data freshness;
- compare the new path against the frozen legacy baseline;
- require owner acceptance before merge or deployment.

## Current implementation status

R1 candidate adds `BasicAnalyticsDiagnostics` as a read-only module and attaches its output to the existing analysis result. It does not alter the legacy decision expression, data source, thresholds, UI decision label, main branch or GitHub Pages deployment.

Automated tests currently cover condition reporting, quality blocking, insufficient inputs, explicit non-use of EMA200/structure/regime in the legacy rule, deep immutability and standalone/embedded source parity. Full browser acceptance and the existing Stage A regression suite remain separate gates.

## Acceptance criteria

No new decision policy is promoted until:
1. every decision can be reconstructed from a versioned snapshot;
2. every WAIT has machine-readable reasons;
3. direction and entry readiness are separately observable;
4. candidate appearances are distinguished from unique events;
5. causal timing, provenance and split isolation are verified;
6. the new policy beats transparent baselines on genuinely untouched data with dependence-aware uncertainty;
7. trade profitability is tested separately with realistic execution costs.

No production merge or deployment is authorized by this document.
