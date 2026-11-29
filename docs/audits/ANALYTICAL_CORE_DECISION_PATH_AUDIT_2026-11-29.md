# Analytical Core and Production Decision-Path Audit
Date: 2026-11-29
Status: initial source audit; no production code changed

## Executive finding

The principal defect is not simply a weak indicator or a bad classifier. The repository has a split analytical architecture:

1. The current `main` app's production `BasicAnalyticsEngine` makes LONG/SHORT/WAIT decisions from a narrow EMA/volume rule.
2. More capable structure, regime, impulse, setup, shadow-context and entry-readiness engines exist in research/integration branches, but are not part of the current `main` production decision path.
3. The research stack has not yet demonstrated a robust, calibrated directional edge or trade expectancy.

Therefore the current app can display richer market evidence than the evidence actually used by its primary LONG/SHORT/WAIT decision. This is the first issue to resolve. Do not solve it by simply relaxing thresholds.

## Scope and source references

- Current `main` HTML: `CryptoAnalyst_StageA_S6_updated.html`, blob `6b5521195454bc3d3be3e18cc7f4fb10682ee48b`.
- Current production analysis path: `BasicAnalyticsEngine.analyze()`, approximately lines 6851–7040 in that blob.
- B2 causal structure engines A–G: research/integration chain and B6 audit PR #26.
- B7 explainable setup engine: PR #27, branch `feature/b7-setup-engine-2026-11-28`.
- Read-only analytical integration: PR #37.
- Market Regime v2: PR #41.
- Market Decision Context Engine: PR #39.
- Shadow Context enrichment and sensitivity: PRs #54, #57, #60.
- Entry Readiness: PR #62.
- Directional Probability v0.1 and sealed 2024 experiment: PR #64.

All referenced PRs are draft/unmerged unless otherwise stated. The PR chains have different bases; they must not be assumed to form one tested, merge-ready branch.

## Finding A — production decision logic is materially narrower than the displayed analytics

In current `main`, `BasicAnalyticsEngine.analyze()`:

- Computes EMA20, EMA50, EMA200, ATR14 and local swing extrema.
- LONG requires close above EMA20, rising EMA20, EMA20 above EMA50, and volume ratio at/above a fixed confirmation threshold.
- SHORT mirrors those conditions.
- Otherwise the result is WAIT.
- EMA200 is calculated and returned for display but is not part of the LONG/SHORT conditions.
- Nearest swing high/low is added as explanatory text only; it is not used as a structural target/room/risk gate.
- No regime-specific rule is used in this production decision.
- B2 structure, S/R zones, BOS/CHoCH, breakout/retest lifecycle, impulse/selloff evidence, and B7 setup candidates do not participate in this production decision path.

Impact: this is a narrow trend-and-volume trigger, not a comprehensive futures market analysis engine. It will naturally miss many event-driven and range-bound scenarios, and its WAIT rate is strongly controlled by the conjunction of fixed conditions.

## Finding B — richer modules exist, but are disconnected from production

The research/integration branches contain:
- B2-A…B2-G causal swings, structure sequence, BOS/CHoCH, zones, breakout/retest lifecycle and chart projection.
- Market Regime v1/v2.
- Market Impulse / selloff classification.
- B7 setup families: BREAKOUT_RETEST, FALSE_BREAKOUT_RECLAIM, TREND_CONTINUATION_AFTER_CORRECTION.
- Zone Context and Breakout Quality evidence.
- Shadow Decision Context.
- Entry Readiness.
- Market Decision Context research candidate.

These modules are useful evidence producers, but their existence and passing deterministic tests do not mean the production app uses them or that their outputs predict profitable outcomes.

PR #37 explicitly states that its integrated market context is read-only and leaves BasicAnalyticsEngine LONG/SHORT/WAIT unchanged. PR #54 also preserves the production decision path. This confirms the integration gap rather than resolving it.

## Finding C — current decision model is over-conjunctive and has no separate directional assessment

The current production engine has only a trade-like direction output (LONG/SHORT) or WAIT. It does not separately answer:
1. What direction has the strongest evidence over a defined horizon?
2. How uncertain or conflicted is that assessment?
3. Is there a valid, timely setup and a reasonable entry location?

This conflates directional bias with entry readiness. It makes WAIT carry several different meanings: no directional edge, incomplete indicators, insufficient volume, trend disagreement, or unsuitable entry context.

Required correction: separate a non-executable Directional Assessment from Entry Readiness. WAIT for entry must not erase a meaningful but uncertain directional assessment.

## Finding D — research evidence argues against threshold loosening as a shortcut

PR #60's impulse sensitivity results show that looser policies increased ALIGNED counts but did not establish better forward outcomes. Strict settings were not better either. No policy should be promoted from these results.

PR #62's entry-readiness replay reported 38,027 WAIT and 12 INVALIDATED across 38,039 candidate appearances. The dominant reason was SHADOW_CONTEXT_NOT_ALIGNED (37,024), with 947 pending confirmations. Only 68 appearances were ALIGNED, and all lacked a selected same-timeframe opposing zone. The sensitivity diagnostic did not rerun the state machine and did not justify promoting freshness thresholds.

PR #39's Market Decision Context replay produced 23 LONG, 11 SHORT and 440 WAIT across 474 overlapping causal prefixes. These are candidate classifications, not independent trades or trade outcomes. B1 validity in this replay was synthetic and no profitability claim is supported.

PR #27's B7 historical replay reported 40 candidates (36 confirmed, 4 pending) across 30 sampled windows; no trend-continuation candidate appeared in that sample. This is too small and narrow to establish setup coverage or quality.

## Finding E — the first directional model did not establish an edge

PR #64's 2024 blind experiment was correctly kept research-only. The model did not consistently outperform the majority and EMA50/EMA200 baselines across 5/10/20-bar horizons, showed an UP bias, and had unresolved probability calibration. The July–December 2024 holdout has been observed and must not be reused to tune this model.

Conclusion: do not integrate Directional Probability Engine v0.1. Use a fresh untouched period (e.g. 2025) or a pre-registered walk-forward design for a new iteration.

## Root-cause assessment

The evidence supports three distinct problems, not one:

1. **Production-path underuse of available analytics (confirmed source-level issue):** the primary decision remains a small EMA/volume conjunction and ignores most of the richer market context.
2. **Research policy calibration and coverage (confirmed empirical concern):** existing shadow/setup/readiness policies produce very sparse aligned states, and relaxing thresholds has not shown better outcomes.
3. **Predictive edge not demonstrated (confirmed experiment result):** the v0.1 directional model did not consistently beat simple baselines.

The evidence does NOT yet establish that the individual B2 structure algorithms are intrinsically bad. B2-A…G have deterministic/casual correctness evidence, but predictive usefulness and live MTF timing remain separate open questions.

## Required remediation plan

### R1 — freeze and instrument the current production baseline
- Preserve the exact current BasicAnalytics behavior as a named baseline.
- Add decision diagnostics that expose every condition, input value, and reason for LONG/SHORT/WAIT.
- Measure WAIT reasons separately instead of reporting only the final WAIT.
- Add fixture cases for trend continuation, countertrend pullback, low-volume drift, range, breakout, failed breakout and transition.

### R2 — build one coherent research candidate pipeline
- Use a single versioned snapshot and cutoff across B1, B2, regime, impulse, B7, zone/breakout context and decision layers.
- Keep B2-F out of hard directional gating until live provider-time spread is measured.
- Keep every feature causal and preserve availability timestamps.
- Reject scope/version/snapshot mismatches; distinguish unavailable evidence from evidence that actively conflicts.

### R3 — separate the outputs
Produce two independent outputs:
- **Directional Assessment:** UP / DOWN / NEUTRAL with horizon, evidence summary, conflicts, data-quality status and calibrated probability only when calibration is demonstrated.
- **Entry Readiness:** READY / WAIT / INVALIDATED with setup identity, confirmation, invalidation and structural room/risk context.

No probability should be presented as calibrated until reliability/Brier/log-loss and uncertainty are evaluated on untouched data.

### R4 — diagnose coverage and outcome quality by setup/regime
For each setup family and regime, report:
- candidate count and unique event count (not every overlapping snapshot as an independent event);
- confirmation and invalidation rates;
- forward returns at fixed horizons;
- adverse/favourable excursion where data supports it;
- baseline comparison and block-bootstrap uncertainty;
- parameter sensitivity without selecting thresholds on the final holdout.

### R5 — validate before production integration
- Use a new untouched period or pre-registered walk-forward protocol.
- Include BTC and ETH first; expand to liquid altcoins only after protocol and data contracts are fixed.
- For trade simulation, include fees, spread, slippage, funding, execution timing and risk sizing.
- Require exact-source review, deterministic tests, historical replay, browser integration and owner acceptance.
- Do not merge/deploy or alter current main until explicit owner approval.

## Immediate next implementation

Start with R1: create a read-only diagnostic wrapper around the current BasicAnalyticsEngine that records the exact reasons and thresholds behind each result, without changing its decisions. In parallel, map the candidate pipeline and reconcile the existing B6/B7/Market Decision/Shadow/Entry Readiness branches into one dependency chain. Only after this audit should a new decision policy be designed.

## Acceptance criteria

The audit is complete only when:
- every production decision can be reconstructed from a versioned snapshot;
- every WAIT has a machine-readable primary and secondary reason;
- direction and entry readiness are separately observable;
- candidate counts and unique event counts are not conflated;
- causal timing and source provenance are verified;
- the new policy beats transparent baselines on untouched data before production promotion.

No production HTML, main branch, LONG/SHORT/WAIT behavior, GitHub Pages deployment or live trading behavior is changed by this audit report.
