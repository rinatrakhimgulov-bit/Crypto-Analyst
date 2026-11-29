# R4 Entry Lifecycle Guard — historical policy sensitivity

Date: 2026-11-29  
Status: completed successfully; research-only sensitivity  
Workflow: [46238134412](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46238134412)  
Artifact: `r4-entry-lifecycle-guard-historical-sensitivity`, ID `15300539443`  
Report generated: 2026-11-29T07:28:36Z

## Purpose

Compare two ways to interpret Entry Readiness invalidation:
- `SNAPSHOT_LOCAL`: preserve the current per-snapshot status.
- `LATCH_FIRST_INVALIDATION`: once a unique setup event has ever been INVALIDATED, keep it `INVALIDATED_LATCHED` in later observations.

Also measure how many unique events would be classified `STALE_BY_AGE_POLICY` under explicit age limits. No default threshold is selected.

## Data

Same six Binance USD-M series and recent archive windows as R3:
- BTCUSDT and ETHUSDT × 1H, 4H, 1D.
- 7,650 snapshots, 38,371 appearances, 784 unique setup events.
- Synthetic B1 replay wrapper; not live Bybit B1.
- Repeated appearances collapsed by provider/venue/symbol/timeframe/setup_id.
- Age is measured in timeframe bars from first candidate availability to last observed snapshot.

## First-invalidation latch

- 8 of 784 unique events were ever INVALIDATED.
- All 8 later returned to WAIT in the stateless Entry Readiness output.
- There were 655 subsequent WAIT/MANUAL_REVIEW observations after first invalidation.
- Under `LATCH_FIRST_INVALIDATION`, all 8 remain `INVALIDATED_LATCHED`; later WAIT observations do not make them eligible for manual review.
- No event reached MANUAL_REVIEW in this replay.

This is a lifecycle consistency improvement if INVALIDATED is intended to mean that the original setup thesis is permanently broken. The latch is still a policy hypothesis; this report does not change the existing Entry Readiness engine.

## Age-threshold sensitivity

Counts are unique events classified stale at their last observation, not counts of live active candidates.

| Max age (bars) | Snapshot-local stale | First-invalidation latch stale | Latched invalidations |
|---:|---:|---:|---:|
| 5 | 471 | 463 | 8 |
| 10 | 462 | 454 | 8 |
| 20 | 427 | 419 | 8 |
| 50 | 406 | 398 | 8 |
| 100 | 372 | 364 | 8 |
| 150 | 313 | 305 | 8 |
| 180 | 281 | 273 | 8 |
| 240 | 61 | 60 | 8 |

The threshold changes the size of the event universe substantially. That does not tell us whether the excluded events were poor setups or good setups that needed more time. The table contains no forward outcome or PnL evidence.

At the last observation, many events were already absent from the latest snapshot because their B2-E lifecycle had rolled out of the 260-bar window. The stale counts are retrospective classifications at last observation, not a proposed current-time filter.

## Interpretation

1. The first-invalidation latch is a defensible lifecycle hypothesis: it prevents a structurally invalidated setup from becoming WAIT or MANUAL_REVIEW again under the same setup ID. It should still be checked against full price paths and event identity.
2. Age thresholds are not ready for promotion. The 5–240 bar sensitivity shows only how many unique events each limit removes.
3. No age threshold is recommended. Before selecting one, build an event-level outcome analysis on unique setup IDs, using future OHLC only for outcome labels and never for setup construction.
4. The current sample has zero MANUAL_REVIEW events, so the sensitivity does not demonstrate that either policy creates better entries.
5. The R4 module is a read-only policy simulator; no production signal, app storage or journal behavior changes.

## Limitations

- Same recent Binance archive windows already used in PR #60/#62/R3; not an independent holdout.
- Synthetic B1 quality wrapper; not live Bybit validator.
- Overlapping snapshots are not independent; R3 collapses them to unique setup events but makes no statistical independence claim.
- No future outcome labels, win rate, expectancy, PnL, fills, fees, funding, spread, slippage, leverage, sizing, liquidation or drawdown.
- The R4 output is policy-count sensitivity only.

## Final status

R4 unit and historical sensitivity workflows passed. No invalidation mode or age threshold was promoted to production. PR #72 remains draft/unmerged/undeployed.
