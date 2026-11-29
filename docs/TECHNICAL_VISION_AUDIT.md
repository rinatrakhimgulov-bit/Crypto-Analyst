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


## Stage 1–5 implementation status (PR #86)

### Causal admission and setup identity

- Every nested `available_at_ms` and `*_available_at_ms` timestamp in admitted packets is validated against `analysis_as_of_ms`.
- Malformed and future availability timestamps block admission.
- B7 candidates require unique non-empty `setup_id`, valid direction/status and an integer availability timestamp.
- Every Shadow decision must map one-to-one to a B7 candidate, with matching `setup_id`, direction, setup status and exact availability timestamp. Orphaned, duplicate, missing, mismatched and incomplete-coverage packets are blocked.
- A directional Technical Vision result requires one confirmed B7 candidate paired with Shadow `ALIGNED`, the same availability timestamp, and a positive finite B7 invalidation level.
- `WATCH`, `CONFLICT`, missing Shadow, missing invalidation or no unambiguous pair cannot produce LONG/SHORT.
- Scoring and final scenario selection use the same latest eligible setup. Invalidation is taken only from that selected setup.
- B2-H line packets are consumed using the actual `lines` schema; future ray events are subject to the same causal cutoff.

### Tests and CI

- Technical Vision unit tests: 17/17 PASS on the latest verified engine run.
- HTML integration tests: 5/5 PASS.
- HTML inline JavaScript syntax parsing: PASS.
- Analytical Engine Integration Candidate: PASS.
- R2 Causal Evidence Pipeline: PASS.
- R2 Browser and Mobile Integration: PASS on PR head `8daa090557e7ac686b29a8e16904f03c80b0da61`; Chromium confirmed the card exists, renders `VALID · WAIT`, shows `RESEARCH_ONLY`, and produces no page errors.

### HTML integration

The tested engine is embedded in `CryptoAnalyst_StageA_S6_updated.html`. The app creates a `technicalVision` result from the same B1 snapshot/cutoff and renders the `Техническое зрение` card. The card resets on instrument/timeframe changes and displays BLOCKED/WAIT safely.

`BasicAnalyticsEngine` is not modified and does not read Technical Vision. The output remains `RESEARCH_ONLY`.

### Historical replay

The existing Binance USD-M dense replay already verifies B7, Shadow and Entry Readiness on every closed candle for BTC/ETH across 1H/4H/1D. A new replay path now invokes Technical Vision on the same per-candle cutoff and includes B2-H rays. The cost-free forward-return report is still research-only and does not represent executable PnL. A first full report completed on 7,530 snapshots. Technical Vision returned 7,526 WAIT, 3 SHORT and 1 LONG; all four directional appearances were on BTCUSDT 4H. The four observations had a 75% positive close-to-close direction rate at 5/10/20 bars, but n=4 is far too small to infer an edge. ETH and BTC 1H/1D produced no directional outputs. This report is preliminary to the exact latest PR head; a rerun with the final UI commit is in progress. No fees, slippage, funding, latency or executable fills are modeled.


Policy version: `technical-vision-policy-v2`. Directional LONG/SHORT now additionally requires a complete one-to-one B7/Shadow coverage packet, exact availability-time equality, Shadow `ALIGNED`, and a positive finite invalidation level. `WATCH` or incomplete coverage cannot qualify.
