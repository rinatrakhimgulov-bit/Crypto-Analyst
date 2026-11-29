# Entry Readiness Engine v1 — research-only

## Purpose
Assess whether a confirmed B7 setup with an ALIGNED Shadow Decision has enough current structural context to be presented for manual review. This is not an order generator and does not emit LONG/SHORT/WAIT production signals.

## Inputs
- B1 snapshot identity and closed candles at one exact analysis cutoff.
- B7 setup candidates.
- Shadow Decision results.
- B2-D zone context with ATR and nearest opposing zone.

Every supplied result must match snapshot ID, symbol, timeframe and analysis cutoff. Scope mismatch fails closed.

## Candidate handling
- PENDING B7 candidates -> WAIT.
- Confirmed candidates whose Shadow state is not ALIGNED -> WAIT.
- Missing or invalid structural invalidation level -> WAIT.
- Current close at or beyond the invalidation level -> INVALIDATED.
- Missing opposing-zone context -> WAIT.
- Current close at or inside the nearest opposing zone -> WAIT.
- Otherwise -> MANUAL_REVIEW, with structural risk distance, room to the opposing zone, and their ratio.

## Important semantics
- structural_invalidation_level is a setup invalidation reference, not a guaranteed stop-loss price.
- room_distance ends at the near boundary of the nearest opposing zone. It is not a Take Profit recommendation.
- structural_reward_risk is a descriptive ratio, not a validated trade R:R or expected return.
- Confirmation age and extension from the confirmation close are reported but not filtered. No age/extension thresholds have been calibrated.
- The engine intentionally leaves entry_price, stop_loss, and take_profit null.
- MANUAL_REVIEW means structural preconditions are measurable; it does not mean enter a trade.

## Non-goals and safety
- No changes to BasicAnalyticsEngine or production LONG/SHORT/WAIT.
- No changes to Shadow Decision or Market Impulse production thresholds.
- No probability, win-rate, profitability or strategy-edge claim.
- No auto-trading, order placement, position sizing, leverage or risk-budget calculation.
- No UI or HTML integration in this first research gate.


## Dense historical replay

The research replay uses the official Binance USD-M public archive with SHA-256 verification, BTCUSDT/ETHUSDT across 1H/4H/1D, a rolling 260-closed-candle window and every-closed-candle sampling. It evaluates the baseline Shadow Decision and Entry Readiness outputs at each exact cutoff.

For MANUAL_REVIEW cases only, the replay uses the latest closed candle close as a hypothetical observation reference, then labels:
- Direction-adjusted close return after 5/10/20 bars, normalized by pre-cutoff ATR.
- Which structural boundary is touched first: B7 invalidation reference or the near edge of the opposing active zone.
- If both boundaries are touched in one candle, the result is AMBIGUOUS_SAME_CANDLE because OHLC does not reveal intrabar ordering.

These are retrospective labels, not simulated fills, trades, stop-losses, take-profits or PnL. Candidate appearances overlap between adjacent snapshots and are not independent.


## Swing-pivot fallback research (not production behavior)

When no non-stale opposing B2-D zone exists, the replay separately measures whether a confirmed B2-A opposing swing pivot exists. It records pivot distance in ATR, pivot age in bars, and retrospective first-touch outcomes against the B7 invalidation reference. This is diagnostic only: the v1 engine continues to require a B2-D zone and does not substitute a swing pivot as a target.


## Dense replay findings (2026-11-29)

- Binance USD-M archive: BTCUSDT and ETHUSDT × 1H/4H/1D; 2,720 causal snapshots and 12,369 candidate appearances.
- Shadow Decision produced 25 ALIGNED appearances. Entry Readiness v1 produced zero MANUAL_REVIEW cases because none of those 25 had a non-stale opposing B2-D zone available.
- A confirmed opposing B2-A swing pivot existed in 19 of the 25 cases. Eleven pivots had already been touched in the signal candle itself. Eight were still ahead of price, but only six also had positive structural room and positive distance to invalidation.
- All six usable pivot references had structural room/risk below 1:1: BTC 1H median 0.350 (n=3), BTC 4H 0.159 (n=2), BTC 1D 0.117 (n=1). No usable cases appeared on ETH in this sample.
- Of those six, two reached the swing pivot first within 5 bars; four did not touch either boundary within 20 bars. These are descriptive labels, not trades or PnL.
- Therefore a swing pivot is not promoted as a substitute target in v1. The small, overlapping sample does not establish a predictive edge.

These results show a structural-context gap, not a reason to weaken the ALIGNED filter or fabricate a target.


## Higher-timeframe zone research (diagnostic only)

For each ALIGNED 1H candidate, the replay checks 4H and 1D B2-D zones; for each ALIGNED 4H candidate, it checks 1D zones. The higher-timeframe candle is selected only when its close plus the 500ms finality lag is at or before the lower-timeframe snapshot cutoff. Only FRESH/AGING zones on the opposing side of the lower-timeframe close are considered. Distance is normalized by the candidate timeframe ATR. These references are reported separately and do not change Entry Readiness v1 status.


## Rolling local-extreme research (diagnostic only)

The replay also evaluates prior-candle rolling extremes over 20, 50 and 100 bars. For LONG, it selects the highest prior high; for SHORT, the lowest prior low. The signal candle is excluded from the lookback, and any extreme already touched by the signal candle is rejected as a forward reference. The report records age, ATR distance, structural room/risk and 5/10/20-bar first-touch outcomes. These references do not change Entry Readiness v1 status.

## Validation gates
1. Deterministic unit tests for both directions, pending/non-aligned cases, invalidation, opposing-zone obstruction, missing context and scope mismatch.
2. Dense causal historical replay across BTC/ETH and 1H/4H/1D.
3. Inspect selection bias and overlapping candidate appearances.
4. Only after research, decide whether any age, extension or structural R:R filter merits calibration.
5. Keep the module isolated until owner review and browser acceptance.
