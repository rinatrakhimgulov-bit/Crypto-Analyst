# Stage F — V14/V15 outcome evidence review (2026-12-03)

Status: research, not production trading authorization. No core, policy or UI change in this review.

## Verified CI evidence
- V14: 2888d2eaa74397c94771637c7b5f66273369933e, historical run 47093285650, job 144207554294 SUCCESS; B+ compatibility run 47093285656 SUCCESS.
- V15: eff67b45e6b9a627caac3b665bfa4b476692dc30, historical run 47093678410, job 144208902323 SUCCESS; B+ compatibility run 47093678252 SUCCESS.
- V16: 2282cb37cfe9e895f3b9a8e008697bfad40c9813; historical run 47094348837 in progress at evidence review; compatibility run 47094348576 SUCCESS.

Frozen hypothetical protocol: next full 15m open after observed confirmation; original B7 invalidation as stop; gross 2R target; 48 bars; 5 bps fee and 5 bps adverse slippage per side, 5 bps funding reserve. Stop first on ambiguous OHLC; opening stop gaps at open. Modelled net R denominator includes modelled stop loss and costs. These are event outcomes, not portfolio returns, independent trials or exchange executions.

## V14
5,160 admitted snapshots; mixed 4H quarterly sampling and fixed 15m intraday windows. 389 events, 17 entry beyond invalidation, 372 evaluated, 100 positive (26.88%), 94 target, 222 stop, 56 timeout; sum -163.0328842983 R, mean -0.4382604417 R.
- With daily: 182 evaluated, 50 positive, sum -80.5957688028 R.
- Against daily: 190 evaluated, 50 positive, sum -82.4371154955 R.
- TREND_CONTINUATION_AFTER_CORRECTION: 212 evaluated, 61 positive, sum -75.937019312 R.
- FALSE_BREAKOUT_RECLAIM: 43 evaluated, 10 positive, sum -22.849599273 R.
- BREAKOUT_RETEST: 117 evaluated, 29 positive, sum -64.246265714 R.
- All 12 instrument-period cells negative mean. No tested type supports a positive mean under this protocol.

## V15
Separate calendar weeks 2025-03-03 to 03-10 and 2025-10-06 to 10-13 UTC; BTC and ETH, 2,688 admitted 15m observations, 174 events, 155 evaluated, 60 positive (38.71%), 46 target, 87 stop, 22 timeout; sum -36.9723598222 R, mean -0.2385313537 R. Sparse 4H subset of the same dense observations: 14 events, 11 evaluated. Dense coverage is not trading efficacy.
- 96 of 155 evaluated events overlapped earlier open events in the same symbol; peak per instrument-week up to six.
- 31 of 174 events touched original invalidation in the candle before modeled entry. Ex-post diagnostic subset without that touch: 143 evaluated, 58 positive, sum -27.7189222826 R, still negative mean. This subset is not a validated trading rule.
- All four instrument-week cells negative mean under the original protocol.

## Research decision
Do not promote current B7 confirmations into execution recommendations. Keep structural observations and manual risk calculator. Do not tune target, stop, cadence or filters to rescue these results. Await paired V16 evidence before changing the admission policy; strict Shadow ALIGNED is a research comparator, not a replay of the entire old app.

Separate subsequent diagnostics of source B7 event validity, entry delay, stop-distance/ATR and cost burden, favorable/adverse excursions, and original versus delayed entry timing; preregister on a separate evaluation dataset before changing trading rules. Review original B7 event semantics independently of outcomes. Negative event outcomes do not establish an error in swing/zone detection, nor do structural invariants prove trading efficacy.
