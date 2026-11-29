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


## Stage 1 implementation update

Implemented on the PR head branch:

- Recursive admission check for every nested `available_at_ms` and `*_available_at_ms` field in VALID packets. Any malformed timestamp or timestamp later than `analysis_as_of_ms` blocks the Technical Vision result.
- B7 setup candidate validation: required identity, direction, status and availability; duplicate `setup_id` values are rejected.
- Shadow decisions are bound to an existing B7 `setup_id`; duplicate, orphaned, direction/status-mismatched or invalid-state overlays are rejected.
- Directional scoring uses one latest available B7 candidate and only its matching Shadow overlay. Shadow is not counted as an independent setup confirmation.
- The selected scenario's own B7 invalidation is used. If a valid selected scenario cannot be established, the final result is WAIT rather than borrowing a level from another setup.
- Technical Vision remains `RESEARCH_ONLY`; BasicAnalytics production decision is unchanged.

Verification:
- `node --check src/analysis/technical-vision-engine.js`: PASS
- `node tests/technical-vision-engine.test.cjs`: 10/10 PASS on GitHub Actions run [46254184608](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46254184608)
- Analytical Engine Integration Candidate workflow: PASS on the same head commit.
- Historical BTC/ETH replay, browser UI integration and trading-edge validation are not claimed complete.
