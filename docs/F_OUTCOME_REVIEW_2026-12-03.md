# Stage F — V14/V15 outcome evidence review (2026-12-03)

Status: research, not production trading authorization. No core, policy or UI change in this review.

## Verified CI evidence
- V14: 2888d2eaa74397c94771637c7b5f66273369933e, historical run 47093285650, job 144207554294 SUCCESS; B+ compatibility run 47093285656 SUCCESS.
- V15: eff67b45e6b9a627caac3b665bfa4b476692dc30, historical run 47093678410, job 144208902323 SUCCESS; B+ compatibility run 47093678252 SUCCESS.
- V16: 2282cb37cfe9e895f3b9a8e008697bfad40c9813; historical run 47094348837 in progress at evidence review; compatibility run 47094348576 SUCCESS.

Frozen hypothetical protocol: next full 15m open after observed confirmation; original B7 invalidation as stop; gross 2R target; 48 bars; 5 bps fee and 5 bps adverse slippage per side, 5 bps funding reserve. Stop first on ambiguous OHLC; opening stop gaps at open. Modelled net R denominator includes modelled stop loss and costs. These are event outcomes, not portfolio returns, independent trials or exchange executions.

## V14
5,160 admitted snapshots; mixed 4H quarterly sampling and fixed 15m intraday windows. 389 events, 17 entry beyond invalidation, 372 evaluated, 100 positive (26.88%), 94 target, 222 stop, 56 timeout; sum -163.0328842983 R, mean -0.4382604417 R.
- With daily: 182 evaluated, 50 positive, sum -80.5957688028 R.
- Against daily: 190 evaluated, 50 positive, sum -82.4371154955 R.
- TREND_CONTINUATION_AFTER_CORRECTION: 212 evaluated, 61 positive, sum -75.937019312 R.
- FALSE_BREAKOUT_RECLAIM: 43 evaluated, 10 positive, sum -22.849599273 R.
- BREAKOUT_RETEST: 117 evaluated, 29 positive, sum -64.246265714 R.
- All 12 instrument-period cells negative mean. No tested type supports a positive mean under this protocol.

## V15
Separate calendar weeks 2025-03-03 to 03-10 and 2025-10-06 to 10-13 UTC; BTC and ETH, 2,688 admitted 15m observations, 174 events, 155 evaluated, 60 positive (38.71%), 46 target, 87 stop, 22 timeout; sum -36.9723598222 R, mean -0.2385313537 R. Sparse 4H subset of the same dense observations: 14 events, 11 evaluated. Dense coverage is not trading efficacy.
- 96 of 155 evaluated events overlapped earlier open events in the same symbol; peak per instrument-week up to six.
- 31 of 174 events touched original invalidation in the candle before modeled entry. Ex-post diagnostic subset without that touch: 143 evaluated, 58 positive, sum -27.7189222826 R, still negative mean. This subset is not a validated trading rule.
- All four instrument-week cells negative mean under the original protocol.

## Research decision
Do not promote current B7 confirmations into execution recommendations. Keep structural observations and manual risk calculator. Do not tune target, stop, cadence or filters to rescue these results. Await paired V16 evidence before changing the admission policy; strict Shadow ALIGNED is a research comparator, not a replay of the entire old app.

Separate subsequent diagnostics of source B7 event validity, entry delay, stop-distance/ATR and cost burden, favorable/adverse excursions, and original versus delayed entry timing; preregister on a separate evaluation dataset before changing trading rules. Review original B7 event semantics independently of outcomes. Negative event outcomes do not establish an error in swing/zone detection, nor do structural invariants prove trading efficacy.

## V22 verified 5m comparison (2026-12-03)
- Exact source e0daa1065f75d78c81b986c50f963f4478d6d8d5; CI run [47105874672](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/47105874672), job 144251415622 SUCCESS; evidence artifact 15720907012. Same-head compatibility run 47105874789 SUCCESS.
- Third-party Bybit archives, not OKX execution data. All 372 original evaluated cases matched native 5m/15m OHLC; same-entry 5m reproduces original aggregate results exactly.
- Baseline 372 entries / 100 positive / -163.0328843 R / -0.4382604 R per entry. Wait5m 269 entries / 79 positive / -107.5380077 R / -0.3997695 R per entry / -0.2890807 R per original candidate. 103 skipped (88 barrier touched, 8 during delay, 7 no confirmation). Positive rate 26.88% -> 29.37%; total modeled stop exits 222 -> 142. Event sums are not portfolio PnL, and R denominators depend on entry.
- BTC: 203 -> 145 entries, positive 53 -> 47, mean -0.4448053 -> -0.3638913 R; positive rate 26.11% -> 32.41%. ETH: 169 -> 124 entries, positive 47 -> 32, mean -0.4303989 -> -0.4417239 R; positive rate 27.81% -> 25.81%. Per-entry mean improves in 6/12 cells, per-candidate mean in 11/12. Not evidence of profitable timing or universal improvement.

## V23 frozen replication protocol
One working branch: `feature/risk-planner-2026-12-03`. No new folders, branches or B7/production changes. Preserve V22 confirmation, delay, horizon, stops, targets and costs. Fixed new V22 periods 2025-02-03 to 2025-02-10 UTC and 2025-08-04 to 2025-08-11 UTC, 15m cadence, both BTC and ETH. These periods are new to V22, not asserted globally unseen across every earlier study. Report all candidates, entered counts, per-candidate and per-entry results, separately by symbol and 4H phase. No rule changes or post-selection by subgroup. Pin exact V22 5m archive revision and byte hashes. Fail on missing paired coverage; require nonzero evaluated events in all four cells. No promotion or OKX universe expansion until results are reviewed. V23 historical CI not yet verified at commit time.

## V24 — complete case-context audit (exploratory, pending CI)

Freeze the V14 cohort: 372 evaluated, 100 net positive, 222 stops, 91 original targets reached after stop. Use the same entry, barriers, costs and horizon. Record a causal feature snapshot before evaluating the outcome: 1D/4H/1H/15M structure, protected levels, recent pivots and events, ranges, zones, retests, trendline context, regime, impulse, volume context, squeeze, anchored VWAP, heatmap, profile coverage, B7 evidence and exact matching Shadow/Entry Readiness plus Technical Vision. Separate outcome path: 48 native 15m bars, matched 144 native 5m bars, direction-only returns, excursions, post-stop class, independent isolated snapshots at exit and horizon. Native 5m has OHLC only; not a new structural/volume engine. Post-event snapshots reset MTF memory, are descriptive only, and may be blocked; they cannot be used as pre-entry features. Profile or other missing module data remains explicitly missing. Use fixed diagnostic bins, no optimized thresholds, no strategy changes; overlapping cases are not independent; selected B7 universe is not all market opportunities. Store per-case JSONL and compact summary in existing five-minute artifact. Review coverage before conclusions. All data third-party Bybit, no live OKX inference. V23 CI succeeded; not proof of trading edge. No production changes.

## V25 — B7 v2 R1 causal route discovery (pending CI)

V24 completed successfully: 372 cases, 100 positive, 174 directional closes in original direction at 12h; false breakout 29/43 direction-positive, 10/43 net positive; near-stop subgroup and all-WAIT overlay are diagnostics, not calibrated filters. User-approved target 55% net-positive event rate with gross 2R target, subject to positive net expectancy, adequate frequency and independent evidence. Do not optimize toward the target.

New research-only module `src/analysis/b7-context-hypothesis-engine.mjs`: four routes seeded independently of legacy B7, on previously known 1H zones / confirmed 4H range geometry and native 15m closes. PULLBACK requires opposite established 1H structure within established 4H trend, records 1D relation (not a veto). RANGE_REJECTION tests boundary contact; RANGE_BREAK_HOLD tests close beyond frozen range edge; LOCAL_REVERSAL requires fresh 15m CHoCH at prior 1H zone. Frozen invalidation, no same-bar seed/formation/trigger, later close reclaim then later close beyond formation extreme; stop touch or missing/gapped input kills hypotheses, fixed 48-bar expiry. READY is only positive reference risk, not execution readiness. Candidate/ready/triggered can occur on one observation after formation; ACTIVE/RESOLVED are not implemented in the engine, outcome is separate. Both directions permitted; conflicts labeled and counted as independent events, not portfolio. Candle tags are diagnostics, not admission filters; context fields record impulse, ATR, AVWAP, rays and space but do not weight decisions. No claim of a fully developed scenario system: compression, explicit false-break reclaim and volume-aware context remain to research. Existing workflow runs six deterministic fixtures and four previously studied BTC/ETH cells (Feb 3–10 and Aug 4–11 2025, dense 15m); asserts legacy 230/65, compares all V2 route events by type and candle tags including triggers without legacy confirmation, same frozen 12h outcome costs and 2R policy. Native 5m paired execution diagnostics, no 5m authority. Preserve all cases and report, no production changes. No independent holdout until rules frozen after development. No B2 change, no new branch or directory.

### V25 architecture registration correction

The V25 lifecycle fixtures passed on run 47119483590. Compatibility run 47119483270 failed immediately at source inventory validation (`SOURCE_FILE_UNREGISTERED:src/analysis/b7-context-hypothesis-engine.mjs`); downstream compatibility tests were skipped. Register the new isolated ESM module and include its tests in the existing analysis test command. No production import, build-manifest entry, scenario-rule change, or B2 modification. Rerun architecture/compatibility checks; historical results still pending at correction.

## V26 — frozen-direction / timing / risk decomposition (pending CI)

No change to R1 scenario rules or legacy B7. Repeat V25's four development cells, record both legacy and V2 events on the same calendar windows. Conditional on the original event being evaluable, measure signed close returns at 15m/1h/4h/6h/12h after entry, MFE/MAE in price percentage, post-stop recovery class, and native 5m delayed-entry comparator. Compare original structural stop, 1.5 ATR stop anchored to observed 15m close (not future entry), structural stop + 0.5 ATR with target recomputed to gross 2R, and the same widened structural stop with original target fixed (not necessarily 2R). Fixed target separates barrier-distance sensitivity from a joint change of stop and reward. Preserve original event eligibility and horizon; report each variant's excluded statuses and matched-original vs variant net R. 15m ATR is from the already admitted snapshot. No winner selection, no wider-stop promotion; groups are descriptive and overlapping. Tests cover mirrored long/short, stop recovery, unchanged target, and missing ATR. V25 and V26 report in the existing workflow, JSONL artifact. No B2 or production modification, no new branch or folder. V25 replay step passed; raw report was not yet accessible at this commit. V25 compatibility registration fix had architecture, test:architecture and ESM build steps pass; entire workflow still pending at check.

## V24 individual-case secondary audit — 2026-12-03

Downloaded and inspected actual artifact 15725822846 (run 47113977225), all 372 JSONL records, 100 net positives. Use only `pre.frames` for pre-entry features; `baseline.netR > 0` for outcome, not the subsequent path as a predictor. Assert observation timestamp and latest 15m close <= observation. This is post-hoc descriptive analysis of the already examined cohort, not new independent evidence. No threshold selection or rule change.

### Candle tags at current confirmation

Use pre.frames['15m'].candleFeatures. WITH means hammer/bullish_engulfing for LONG or shooting_star/bearish_engulfing for SHORT. Multiple same-direction tags are their own groups. OPPOSITE only when no WITH tag and at least one opposite tag; NONE otherwise. Doji is separate and not a directional tag. Columns n / positive / mean net R:

| Tag | n | positive | mean R |
|---|---:|---:|---:|
| hammer only | 28 | 10 | -0.323 |
| bullish_engulfing only | 122 | 41 | -0.265 |
| hammer + bullish_engulfing | 5 | 1 | -0.543 |
| shooting_star only | 24 | 6 | -0.467 |
| bearish_engulfing only | 81 | 15 | -0.584 |
| shooting_star + bearish_engulfing | 2 | 0 | -1.000 |
| NONE | 102 | 23 | -0.546 |
| OPPOSITE | 8 | 4 | -0.344 |

All 212 legacy continuation events required WITH by construction (61 positive); cannot infer incremental candle value there. Breakout/retest: WITH 10/37, -0.519R vs NONE 16/75, -0.588R (OPPOSITE 3/5, -0.186R); false breakout reclaim: WITH 2/13, -0.726R vs NONE 7/27, -0.429R (OPPOSITE 1/3, -0.608R). Different route populations, side mix and selection bias prevent causal interpretation. Eight opposite tags are not evidence of profitable contrarian candles.

### Other context

15m volume.activity HIGH 29/116 (-0.498R), LOW 34/116 (-0.382R), NORMAL 37/140 (-0.436R). 15m squeeze.state EXPANSION 62/236 (-0.439R), SQUEEZE 38/136 (-0.438R). AVWAP classification: compare current 15m observation price against every anchor value in the indicated frame, with sign of candidate direction, only anchors already known at observation; ALL_WITH if all differences >0, ALL_AGAINST if all <0, MIXED otherwise. 15m ALL_WITH 56/199 (-0.405R), MIXED 41/161 (-0.475R), ALL_AGAINST 3/12 (-0.494R). 1h ALL_WITH 50/162 (-0.356R), ALL_AGAINST 8/26 (-0.330R), MIXED 42/184 (-0.526R). These simple state splits alone do not rescue B7. Presence of volume/squeeze/AVWAP differs from evidence of utility.

### Contextual counterexample replicated descriptively across symbols

Legacy continuation (local B7) relative to established 4h structure, not the 4h-vs-1d phase: WITH 19/88 (-0.517R), AGAINST 42/124 (-0.245R). BTC WITH 11/52 (-0.539R) vs AGAINST 22/64 (-0.243R); ETH WITH 8/36 (-0.486R) vs AGAINST 20/60 (-0.248R). All negative. Do not select countertrend as a trading rule: sample is conditional on weak legacy B7, symbols/time windows overlap, and R1 routes differ. It does support testing correction-direction scenarios separately from parent-trend continuation rather than universal higher-TF veto. Legacy correction candle count: one 20/70 (-0.315R), two 32/113 (-0.381R), three 9/29 (-0.373R); simply requiring more opposite-color candles is not supported as a sufficient improvement. True structural correction still needs investigation.

Next: V25/V26 on their frozen development cohort; both route replay steps passed at check, numerical reports unavailable while full CI jobs run. Keep rules and code unchanged until reports are reviewed; no duplicate workflow required for this documentation-only audit.

## Dedicated B7 decision core — research charter (2026-12-03)

User explicitly approved a separate B7 branch and focus on decision-layer research. Branch: `feature/b7-decision-core-2026-12-03`; base: `341ae3be7164eb8c2c99edba818adc40311e3449`. No changes to scenario rules, analytical kernel, production imports, deployment, or main in this checkpoint. The old branch remains a frozen continuation checkpoint for B7; existing workflows can finish on their original commits.

Proposed internal responsibilities (design contract, not implemented yet):

1. Context adapter: read admitted B1/B2 facts, market regime, impulse, levels, volatility, AVWAP/profile and provenance at a shared cutoff. Unknown data are not bearish or bullish evidence.
2. Scenario registry: versioned independent hypotheses, each with causal seed, formation conditions, horizon, evidence, invalidation and expiry; include trend continuation, correction movement, range reaction, break-and-hold, false-break reclaim, structural reversal and compression as research families. Preserve existing candle features; test their incremental contribution rather than require them universally.
3. Lifecycle and evidence memory: allow sequential confirmation, opposition and cancellation. Keep symbol/venue/timeframe scope separate. Deduplicate correlated evidence and related events. Do not rewrite earlier states using later information.
4. Competition/selection: compare candidate hypotheses on equivalent execution horizon and context; distinct horizons may coexist. No winner by arbitrary score or number of confirmations. Estimate conditional outcomes only on development data; explicit unknown or insufficient sample, uncertainty and coverage. Conflict or no defensible candidate => WAIT. A ranking model must itself be independently validated against simple alternatives.
5. Entry and feasibility: separate direction from 15m/5m trigger, frozen invalidation, stop model, target geometry, cost/slippage/funding and liquidity. No automatic orders. Risk planner remains a downstream manual decision aid; scenario evidence is not position sizing authority.
6. Evaluation: event-level and non-overlapping portfolio-style diagnostics kept separate; compare legacy, R1, selection policies and matched no-signal examples. Report net mean R, hit rate, coverage, uncertainty, drawdown when a sequential simulation is defined, and per-symbol/phase results. Hold out new periods and instruments; account for correlated events and multiple testing. 55% and gross 2R are development goals, not established performance or justification for tuning on the holdout.

First gate: read the actual V25/V26 numeric reports from the original CI runs before changing rules. V24 results are prior evidence, not R1 results. If routes are inadequate, investigate all admitted market states, including no-signal states, using outcome labels for research only and reconstructing pre-event features without lookahead. Do not select only profitable moves. Test distinct scenario families and matched controls on future/held-out data. Preserve old B7, current R1 and V26 protocols as baselines. No production promotion before user-approved evidence gate.
