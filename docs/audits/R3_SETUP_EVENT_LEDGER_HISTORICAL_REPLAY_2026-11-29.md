# R3 Setup Event Ledger — dense historical replay

Date: 2026-11-29  
Status: completed successfully; research-only  
Workflow: [46237586826](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46237586826)  
Artifact: `r3-setup-event-ledger-historical-replay`, ID `15300742026`  
Report generated: 2026-11-29T07:21:24Z

## Dataset and method

- Binance official public USD-M futures archive; SHA-256 verified.
- BTCUSDT and ETHUSDT on 1H, 4H and 1D.
- 260 closed candles of rolling warmup; every subsequent closed candle processed, stride 1.
- 7,650 chronological snapshots across six series.
- Synthetic R2-shaped replay packets are assembled from the same B2/B7/Shadow/Entry engines. The packet source is explicitly `SYNTHETIC_REPLAY`; this is not live B1 validation and not output from the live application's R2 pipeline.
- The separate R3 unit integration test feeds actual R2 Causal Evidence Pipeline output into the ledger.

## Main result: repeated appearances vs unique events

<badge color="success">Replay and report validation passed</badge>

| Measure | Result |
|---|---:|
| Snapshots | 7,650 |
| Candidate appearances | 38,371 |
| Unique setup events | 784 |
| Repeated appearances collapsed | 37,587 |
| Share of appearances that were repeats | 97.96% |
| Events observed more than once | 481 of 784 |
| State transitions recorded | 7,846 |

The 38,371 appearances are not 38,371 independent setups. The ledger reduced them to 784 unique provider/venue/symbol/timeframe/setup identities. This is the correct unit for subsequent event-level outcome analysis.

### Per-series counts

| Series | Snapshots | Appearances | Unique events | Repeats collapsed | Repeated events |
|---|---:|---:|---:|---:|---:|
| BTC 1H | 2,329 | 16,586 | 344 | 16,242 | 212 |
| BTC 4H | 1,123 | 2,865 | 65 | 2,800 | 38 |
| BTC 1D | 373 | 1,436 | 23 | 1,413 | 13 |
| ETH 1H | 2,329 | 12,893 | 271 | 12,622 | 168 |
| ETH 4H | 1,123 | 4,516 | 75 | 4,441 | 48 |
| ETH 1D | 373 | 75 | 6 | 69 | 2 |

## Event age and retention

Age is measured in timeframe bars from the candidate's first `available_at_ms` to its last observed snapshot. It is diagnostic only, not an expiry policy.

| Series | Median age at last observation | Maximum age |
|---|---:|---:|
| BTC 1H | 72 bars | 250 bars |
| BTC 4H | 37 bars | 249 bars |
| BTC 1D | 23 bars | 250 bars |
| ETH 1H | 84 bars | 248 bars |
| ETH 4H | 123 bars | 249 bars |
| ETH 1D | 0 bars | 40 bars |

The maximum ages near 250 bars are consistent with the 260-bar rolling window. Source inspection confirms B7 re-emits confirmed retest candidates while their B2-E lifecycle remains in the rolling lifecycle list; there is no separate age expiry for confirmed candidates in B7. Entry Readiness reports confirmation age but marks its age policy `REPORTED_ONLY_NOT_CALIBRATED`.

This does not prove that a 250-bar-old setup should be expired. It proves that candidate presence alone is not evidence of a fresh setup. An age policy must be tested on unique events and future outcomes before promotion.

## State transitions and invalidation finding

Across 784 unique events:
- 50 were ever observed as Shadow ALIGNED.
- 8 were ever observed as Entry Readiness INVALIDATED.
- 0 were ever MANUAL_REVIEW.
- Latest Entry Readiness state for all 784 event records was WAIT.
- Latest Shadow states: CONFLICT 348, UNCONFIRMED 242, WATCH 90, PENDING 104, ALIGNED 0.

A significant lifecycle issue appeared:
- 8 unique events transitioned from WAIT to INVALIDATED.
- Those same 8 later transitioned from INVALIDATED back to WAIT.
- Across those events there were 655 later WAIT/MANUAL_REVIEW observations after the first invalidation.
- No event reached MANUAL_REVIEW in this replay.

Entry Readiness is stateless per snapshot: it recomputes current-close distance to the invalidation level. It does not remember a previous invalidation. B7 can continue emitting the same confirmed lifecycle while it remains in the rolling window. Therefore an event can be marked INVALIDATED on one snapshot and later return as WAIT when price moves back across the level.

If INVALIDATED is intended to mean that the original setup thesis is permanently broken, the application needs a first-invalidation latch keyed by stable setup ID. That is a lifecycle policy decision, not a threshold to guess. R3 records the first invalidation and reversion but does not enforce a production latch.

## Implications

1. Future training and evaluation must use unique setup events, not every repeated appearance.
2. Candidate age must be visible and studied. Do not impose an arbitrary 10/20/50/100-bar expiry without event-level outcome evidence.
3. Decide explicitly whether INVALIDATED is terminal. If yes, preserve the first invalidation across subsequent snapshots and require a new setup ID for a genuinely new setup.
4. Keep Shadow context changes as observations, not independent setups.
5. The 50 ALIGNED unique events and zero MANUAL_REVIEW events are not evidence of profitability or failure by themselves; this report does not evaluate outcomes.

## Limitations

- Synthetic historical B1 wrapper after Binance archive OHLCV checks; not live Bybit B1.
- The same recent archive windows were already used in PR #60/#62 research. This is not a new independent holdout.
- Rolling snapshots overlap. The ledger collapses repeated appearances but makes no statistical independence claim.
- Fixed 500ms time-derived finality lag.
- No forward outcome labels, win rate, probability, trade PnL, fees, funding, spread, slippage, leverage, sizing, liquidation, expectancy or drawdown are calculated.

## Final status

The event ledger and historical replay are validated as research tools. They demonstrate that repeated candidate appearances dominate the raw counts and expose nonterminal invalidation behavior. No age threshold, invalidation policy, Shadow policy or production signal has been changed. No merge or deployment is approved.
