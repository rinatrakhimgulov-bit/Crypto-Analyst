# Shadow Event Episode Replay v2

Date: 2026-11-29
Status: research-only validation method
Branch: research/shadow-event-episode-validation-2026-11-29

## Purpose

The dense per-candle replay counts candidate appearances. The same B7 setup can persist across many adjacent snapshots, so appearance-level counts overweight persistent candidates and their overlapping future-return windows. Version 2 adds first-confirmed event and lifecycle-episode summaries without removing the original per-appearance metrics.

## Identity levels

1. Snapshot appearance: one setup shown in one closed-candle snapshot.
2. Setup event: one stable B7 setup_id, counted only at its first confirmed observation.
3. Lifecycle episode: one stable B7 evidence.lifecycle_id, counted only at its first confirmed observation. Multiple setup hypotheses from the same lifecycle are treated as one underlying episode.
4. Ambiguous lifecycle: if the first confirmed snapshot contains opposing LONG and SHORT hypotheses for the same lifecycle_id, that lifecycle is excluded from lifecycle-first directional outcomes and counted separately.

The identity scope is per symbol/timeframe replay series. The report does not claim global identity across symbols or timeframes. If B7 lifecycle_id is absent, setup_id is used as a fallback and labelled.

## First-confirmed selection

- Replay proceeds chronologically over every closed candle after the fixed warm-up.
- Only candidates with setup_status CONFIRMED are eligible.
- The first confirmed observation for each setup_id and lifecycle_id is frozen.
- Later appearances and later Shadow-state changes do not replace the first observation.
- available_at_ms must be an integer no later than the snapshot analysis cutoff.
- The signal close and ATR are taken from the first confirmed snapshot only.

This prevents hindsight selection of the most favourable state reached later in the same lifecycle.

## Outcome labels

For 5, 10 and 20 closed bars after the first-confirmed signal:
- Compute future close return from the signal close.
- Normalize by ATR known at the signal snapshot.
- Sign-adjust by candidate direction: positive means price moved in the candidate's direction; negative means it moved against it.

These are descriptive directional close returns, not trade PnL.

## Non-overlapping horizon counts

For each symbol/timeframe and horizon, lifecycle events are sorted chronologically. A greedy event is selected only when its signal bar is strictly later than the prior selected event's signal bar plus the horizon. This produces a conservative count with no shared horizon window within that series.

The greedy count is descriptive. It is not a statistical confidence interval and does not replace block/episode bootstrap.

## Report outputs

- Per-appearance metrics retained for comparison.
- First-confirmed unique setup_id metrics.
- First-confirmed lifecycle_id metrics.
- Ambiguous lifecycle count.
- Outcome breakdown by Shadow state, regime alignment, impulse alignment, setup type, direction and reason signature.
- Greedy non-overlapping event count for each horizon.

## Explicit limitations

- No block bootstrap, confidence intervals or significance tests in v2.
- Events can remain dependent across different lifecycle IDs and market regimes.
- No cross-symbol or cross-timeframe deduplication guarantee.
- Historical B1 quality is still represented by the replay's synthetic VALID wrapper after archive/CSV integrity checks; this is not live B1 validator evidence.
- No intrabar path, spread, fees, slippage, funding, leverage, sizing, PnL, expectancy or drawdown.
- No thresholds or production policies are changed or promoted.
