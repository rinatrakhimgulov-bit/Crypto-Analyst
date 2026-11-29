# Technical Vision — Audit, Gaps, Implementation (2026-11-29)

**Branch:** `feature/technical-vision-integration-2026-11-29`  
**Base commit:** `0325c417f793e9c1035d015aa19465166f4fa957`  
**PR #85:** not modified. **main:** not modified.

## Stage A — Existing modules (base commit)

| Module | Path | Determines | Wired to production decision |
|--------|------|------------|------------------------------|
| B2-A..H | `src/analysis/b2*.js` | Swings, structure, zones, breakout/retest, MTF, projection, trendline rays | Evidence only |
| Regime / Impulse | `market-*-engine.js` | Regime bias, impulse events | Shadow input |
| B7 | `b7-explainable-setup-engine.js` | Explainable setups | Research |
| Shadow | `shadow-decision-engine.js` | ALIGNED/WATCH/CONFLICT | Research |
| Entry readiness | `entry-readiness-engine.js` | MANUAL_REVIEW/WAIT | Research |
| Causal pipeline | `causal-evidence-pipeline.js` | Read-only evidence bundle | Diagnostic |
| BasicAnalyticsEngine | embedded HTML | EMA heuristic LONG/SHORT/WAIT | **Production UI** |

Unit tests on isolated engines ≠ combined vision quality or profitability.

## Gap addressed

No single packet answered: structure + zones + arguments long/short + invalidation + unified WAIT bias without overwriting BasicAnalytics.

## This PR adds

`src/analysis/technical-vision-engine.js` — composes B2/B7/regime/impulse/shadow/zones/breakout/B2-H into `vision_decision` LONG/SHORT/WAIT with `decision_authority: RESEARCH_ONLY` and `production_basic_decision_unchanged: true`.

## Non-claims

- No proven edge on BTC/ETH history
- No full cost-adjusted backtest in this PR
- MTF optional until provider-time calibration
- Geometric pattern catalog deferred

## Historical validation

Prefix replay with costs remains a **separate research run**. CI unit PASS is not profitability.
