# Shadow Exact-Event Binding: Before/After Historical Replay

Date: 2026-11-29

## Result

The exact-event correction passed the deterministic Shadow regression suite, analytical integration, R2 causal pipeline, Chromium/mobile browser integration, impulse-policy sensitivity replay, and the dense historical replay/report validator.

The before/after comparison uses the same Binance USD-M archive files, not merely the same date range. Every symbol/timeframe series has identical archive URLs and SHA-256 values in both runs.

## Reproducibility

| Item | Pre-fix | Post-fix |
|---|---|---|
| Replay run | `46237057219` | `46238603139` |
| Commit | `adffd0ab098c82766b10adc8b3c4e51a6e4656b4` | `a46570dc84d6361197c6e18e38dac67e05164344` |
| Artifact ID | `15299813236` | `15301555458` |
| Artifact SHA-256 | `6a1a57624e6a6897f085430716f20acbec0d8240229d5f4c9b89ed491cddc971` | `0755248e1a4b5c0e17bcbaa1631d10825f0eaee55274e9eeb5831cd3e768dd0c` |
| Report version | `shadow-context-dense-event-replay-v2` | `shadow-context-dense-event-replay-v3` |
| Shadow engine | `1.1.0-shadow-context` | `1.2.0-shadow-context-event-bound` |
| Shadow policy | `shadow-decision-context-policy-v1` | `shadow-decision-context-policy-v2-event-bound` |

Dataset identity was equal across both runs:
- 6 series: BTCUSDT and ETHUSDT on 1H, 4H and 1D.
- 7,650 sampled snapshots.
- 38,371 candidate appearances: 37,422 confirmed and 949 pending.
- 680 unique setup events, 678 unique lifecycle episodes, zero ambiguous same-snapshot opposing-direction lifecycle episodes.
- Every series had the same rows, start/end timestamps and archive checksum set in both artifacts.

## Lifecycle-first outcome comparison

Baseline zone policy: `baseline_035_075`. Counts are first-confirmed lifecycle episodes, not repeated candle appearances.

| Shadow state | Episodes before | Episodes after | H5 median ATR / positive | H10 median ATR / positive | H20 median ATR / positive |
|---|---:|---:|---:|---:|---:|
| ALIGNED | 2 | 3 | -3.70873 / 0.0% → -3.67149 / 33.3% | -3.75842 / 0.0% → -3.45413 / 0.0% | -3.26140 / 0.0% → -3.23338 / 0.0% |
| CONFLICT | 289 | 134 | -0.02696 / 49.13% → -0.17942 / 41.79% | +0.17117 / 53.82% → -0.14428 / 45.52% | -0.11689 / 48.60% → -0.56440 / 40.30% |
| WATCH | 97 | 123 | -0.26724 / 37.11% → -0.25904 / 40.65% | -0.41202 / 41.67% → -0.13404 / 47.54% | -0.19967 / 41.67% → -0.09980 / 47.54% |
| UNCONFIRMED | 290 | 418 | -0.04719 / 47.93% → +0.00928 / 50.24% | -0.30917 / 44.48% → -0.06839 / 49.16% | -0.33949 / 46.21% → -0.19490 / 48.43% |

The former CONFLICT H10 positive rate of 53.82% did not survive the corrected policy; it fell to 45.52%. H20 fell from 48.60% to 40.30%. The previous apparent CONFLICT outcome advantage should not be used as evidence of a predictive edge.

ALIGNED remains extremely rare (3 of 678 lifecycle episodes) and its median directional return remains materially negative at all three horizons. The sample is too small for a performance conclusion, but it clearly does not justify promoting ALIGNED to a trade signal.

## Setup-type outcomes after the correction

| Setup type | Episodes | H5 positive rate | H10 positive rate | H20 positive rate |
|---|---:|---:|---:|---:|
| BREAKOUT_RETEST | 265 | 41.89% | 45.45% | 43.94% |
| FALSE_BREAKOUT_RECLAIM | 177 | 49.72% | 50.85% | 49.15% |
| TREND_CONTINUATION_AFTER_CORRECTION | 236 | 50.00% | 48.51% | 47.21% |

No setup type shows a stable directional advantage in this sample. The lifecycle counts are descriptive; they are not fully independent observations and no significance test or confidence interval is claimed.

## What the fix corrected

The pre-fix Shadow engine selected the latest breakout matching the candidate direction. It did not bind the assessment to the candidate's exact B7 `evidence.breakout_event_id`. This was especially unsafe for `FALSE_BREAKOUT_RECLAIM`, whose candidate direction is intentionally opposite to the original breakout direction.

The corrected engine:
- uses the exact candidate event ID;
- checks original breakout direction for false-breakout reclaim;
- inverts failed-retest semantics for a reclaim candidate;
- rejects duplicate event IDs as ambiguous;
- excludes events after the analysis cutoff;
- does not mutate source arrays while resolving evidence.

The state distribution changed substantially: fewer candidates are labelled CONFLICT and more remain UNCONFIRMED or WATCH. This is a more cautious and better-grounded classification, not a claim that prediction accuracy improved.

## Limits and decision

- B1 historical quality is still a synthetic VALID wrapper after structural CSV checks; live B1 provider timestamp quality is not replayed.
- The replay uses Binance USD-M archives, not the live Bybit feed.
- A fixed 500ms research lag is used for candle finality.
- Lifecycle deduplication reduces repeated appearances, but does not make all remaining episodes statistically independent.
- Greedy non-overlap counts are descriptive only.
- No fills, fees, funding, spread, slippage, leverage, sizing, liquidation, PnL or drawdown are simulated.

**Decision:** accept the exact-event correction as a research fix after CI success, but keep the PR draft and unmerged. Do not promote Shadow states or thresholds into production. The historical results still do not establish a directional or trading edge.
