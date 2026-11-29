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


## Extended dense replay findings (2026-11-29)

- Binance official public USD-M archive, SHA-256 verified. Research window: 1H 90 days, 4H 180 days, 1D 365 days.
- 7,530 causal every-closed-candle snapshots and 38,039 candidate appearances.
- Shadow Decision: 68 ALIGNED appearances (UNCONFIRMED 14,239; CONFLICT 17,416; WATCH 5,369; PENDING 947).
- Entry Readiness v1: zero MANUAL_REVIEW. Twelve candidates were structurally invalidated; the remaining 56 ALIGNED appearances had no usable same-timeframe opposing zone.
- Of the 68 ALIGNED cases, 30 had opposing zones but all were stale; 38 had no zone on the opposing side.
- Same-cutoff higher-timeframe research made 97 checks (1H→4H/1D and 4H→1D). Only one found a non-stale opposing zone: ETHUSDT 1H SHORT using a fresh 1D support zone, 5 daily bars since its last touch, 2.960 ATR room and 2.724 structural room/risk. The other 96 checks found no non-stale opposing zone. One case is not enough to promote an MTF fallback.
- B2-A pivot research: 54/68 had a confirmed opposing pivot; 21 had already been touched in the signal candle; 27 had an untouched pivot with positive room and positive invalidation distance. Median pivot room/risk was below 1 in every series (BTC 1H 0.291 n=15; BTC 4H 0.085 n=4; BTC 1D 0.117 n=1; ETH 1H 0.253 n=5; ETH 4H 0.132 n=2). Of 27, 22 touched the pivot first within 5 bars, one was ambiguous and four touched neither boundary within 20 bars.
- Rolling local-extreme research (prior-candle high/low, signal candle excluded):
  - 20 bars: five eligible references; all had room/risk below 1 and none touched the reference within 20 bars.
  - 50 bars: 23 eligible references; median room/risk by series ranged from 0.093 to 0.920. Only a minority touched the reference first; one case hit structural invalidation first.
  - 100 bars: 32 eligible references. Only BTC 1D had a median above 1 (1.209, n=3), but none of those three references was touched within 20 bars. Other series had median room/risk below 1.
- No same-timeframe zone, stale-zone, B2-A pivot, MTF-zone or rolling-extreme fallback is promoted to production.

These results show that the current structural target sources do not yet support a general entry-readiness pass. Do not weaken freshness or other filters just to create MANUAL_REVIEW cases.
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
