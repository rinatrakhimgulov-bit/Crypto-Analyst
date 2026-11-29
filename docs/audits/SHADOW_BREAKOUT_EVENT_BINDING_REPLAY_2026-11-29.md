# Shadow Breakout Event Binding: Exact-Head Replay Findings

**PR:** [#75](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/75)  
**Dense replay:** [GitHub Actions 46239102756](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46239102756)  
**Artifact:** [shadow-context-dense-recent-replay-report](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46239102756/artifacts/15301830478)  
**Exact head:** `9cab0c744fe912b36a5b3839ee981d5e67d85ae9`  
**Shadow engine:** `1.2.0-shadow-context-event-bound`  
**Policy:** `shadow-decision-context-policy-v2-event-bound`

## Defect and correction

The previous Shadow engine selected the latest same-direction breakout, rather than the breakout event explicitly referenced by the B7 candidate's `evidence.breakout_event_id`. This could bind a candidate to an unrelated later event, especially for `FALSE_BREAKOUT_RECLAIM`, whose candidate direction is opposite the original breakout.

The corrected engine:
- binds to the exact B7 breakout event ID;
- checks original breakout direction and opposite candidate direction for false-breakout reclaim;
- inverts the failed-retest semantics for a valid reclaim;
- rejects duplicate event IDs as ambiguous;
- excludes events after the analysis cutoff;
- keeps missing or mismatched required event evidence from being silently substituted;
- preserves immutable input and reports explicit binding states.

## Exact-head validation

All five exact-head workflows passed:
- Analytical Engine Integration.
- R2 Causal Evidence Pipeline.
- R2 Browser and Mobile Integration (390px viewport, no page errors).
- Shadow Impulse Policy Sensitivity.
- Shadow Context Dense Recent Replay.

The replay report now records the actual engine and policy versions dynamically; a previous hard-coded version string was corrected.

## Dense replay

- 7,530 snapshots.
- 38,039 candidate appearances.
- Shadow states after exact-event binding:
  - UNCONFIRMED: 20,200
  - CONFLICT: 10,311
  - WATCH: 6,772
  - PENDING: 949
  - ALIGNED: 139

For comparison, the earlier same-window replay before exact-event binding recorded 68 ALIGNED and 17,592 CONFLICT appearances. The change materially alters classifications, which is why the event binding fix required a complete historical rerun rather than a source-only unit test.

### Forward close-return diagnostics

For 139 ALIGNED appearances:
- 5 bars: median directional return +0.17455 ATR; positive rate 53.24%.
- 10 bars: median -0.43483 ATR; positive rate 41.73%.
- 20 bars: median -0.44805 ATR; positive rate 41.91%.

These are repeated snapshot appearances, not independent unique trades. The results do not demonstrate a stable directional edge. The positive 5-bar result does not persist at 10/20 bars.

## Entry Readiness remains restrictive

- 7,530 snapshots / 38,039 appearances.
- 136 ALIGNED Entry Readiness appearances.
- 136/136 had no selected non-stale opposing zone.
- 110 were explicitly held by `OPPOSING_ZONE_CONTEXT_UNAVAILABLE`.
- 0 MANUAL_REVIEW approvals.
- 57 pivot-reference cases were separately evaluated: 42 reached the pivot reference first, 12 reached neither within horizon, 1 was same-candle ambiguous, and 2 reached structural invalidation first.

The pivot-reference observation is descriptive only. It does not create an approved target or executable entry.

## Interpretation and boundaries

The event-binding defect is corrected and the exact-head regression suite passes. This improves the correctness of evidence association, not the predictive accuracy of the system.

The dense replay is a classification/research replay using Binance USD-M data and synthetic B1 VALID wrappers after archive integrity checks. It is not a live Bybit test, independent holdout, trade simulation or PnL backtest. No fees, funding, spread, slippage, leverage, sizing, liquidation, expectancy or drawdown are modeled.

Keep PR draft and unmerged. Do not promote Shadow ALIGNED to production LONG/SHORT or change BasicAnalyticsEngine from this result alone.
