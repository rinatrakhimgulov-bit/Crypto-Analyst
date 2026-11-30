# B2-H historical replay audit — 2026-11-29

**Status:** Historical replay completed successfully. This is a geometry/lifecycle audit, not a trading-performance approval.

## Execution

- Repository: `rinatrakhimgulov-bit/Crypto-Analyst`
- Candidate branch: `feature/b2h-trendline-ray-engine-2026-11-29`
- Tested commit: `65ca17c4042979bf0c967e6031eb8dbe14606d5a`
- Historical replay workflow run: [#46259048086](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46259048086) — success
- Integrated B2 application workflow run: [#46259048093](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46259048093) — success
- Historical replay artifact: `b2h-historical-replay-report` (artifact ID `15309258649`)
- Dataset: `mestoness/btc-eth-candles-history`, pinned commit `9ca04178df06ce649f00779a49e11094fe5b1c70`
- The archive is third-party historical Bybit perpetual OHLCV, not a live Bybit capture. The replay harness uses a synthetic B1 quality wrapper.

## Historical coverage and integrity

| Series | Rows | Period (UTC) | Invalid OHLC | Duplicates | Gaps | Off-grid |
|---|---:|---|---:|---:|---:|---:|
| BTCUSDT 1H | 49,957 | 2020-03-25 to 2025-12-05 | 0 | 0 | 0 | 0 |
| BTCUSDT 4H | 12,489 | 2020-03-25 to 2025-12-05 | 0 | 0 | 0 | 0 |
| BTCUSDT 1D | 2,081 | 2020-03-25 to 2025-12-04 | 0 | 0 | 0 | 0 |
| ETHUSDT 1H | 41,447 | 2021-03-15 to 2025-12-05 | 0 | 0 | 0 | 0 |
| ETHUSDT 4H | 10,361 | 2021-03-15 to 2025-12-05 | 0 | 0 | 0 | 0 |
| ETHUSDT 1D | 1,726 | 2021-03-15 to 2025-12-04 | 0 | 0 | 0 | 0 |
| **Total** | **118,061** | | **0** | **0** | **0** | **0** |

Integrity checks validate the downloaded CSVs' internal structure. They do not prove that the third-party archive is byte-for-byte identical to Bybit's own records.

## B2-H rolling replay

The replay evaluated every one-candle step using a rolling 260-candle window across all six series: **116,507 snapshots**.

| Series | Snapshots | Unique candidate pairs | Unique selected lines | Candidate selection rate | Median second-anchor confirmation lag |
|---|---:|---:|---:|---:|---:|
| BTCUSDT 1H | 49,698 | 18,728 | 9,409 | 50.24% | 3.0001 bars |
| BTCUSDT 4H | 12,230 | 4,515 | 2,304 | 51.03% | 3.0000 bars |
| BTCUSDT 1D | 1,822 | 603 | 322 | 53.40% | 3.0000 bars |
| ETHUSDT 1H | 41,188 | 15,292 | 7,745 | 50.65% | 3.0001 bars |
| ETHUSDT 4H | 10,102 | 3,734 | 1,888 | 50.56% | 3.0000 bars |
| ETHUSDT 1D | 1,467 | 551 | 262 | 47.55% | 3.0000 bars |
| **Total** | **116,507** | **43,423** | **21,930** | **50.50%** | |

Across rolling windows, the replay recorded 40,052 candidate lines with at least one contact, 35,318 with a close-through event and 20,772 with a reclaim event. These are event counts over detected candidates, **not** precision, recall, or success rates.

### Prefix/future-data checks

- **18/18 prefix comparisons passed**: 25%, 50%, and 75% cutoffs for each of the six series.
- Each comparison injected future sequence-history records; the injection was non-empty and included future pivots not present in the prefix.
- The full selected-line output, candidate-line output, lifecycle events and diagnostics remained identical to the standalone prefix result.
- Median second-anchor confirmation lag was approximately 3 bars, consistent with the configured 2-bar pivot confirmation plus the safety lag.
- Candidate and selected-line detection sampling lag was 0 bars in this closed-candle replay; candidate-to-selection delay was 0 bars.

These checks support causal prefix stability for this engine and harness. They do not prove that a detected line is a meaningful or tradable line.

## Sensitivity and important findings

### 1. The selected-line cap is almost always saturated

The balanced policy allows up to four selected lines per side (eight total). The rolling average was approximately 7.78–7.88 selected lines per snapshot across every symbol/timeframe. Sensitivity samples with a two-line-per-side cap also averaged approximately 3.96–4.00 of four slots.

This means the current selection policy frequently fills its available slots. It is not yet demonstrating that it can consistently identify only a small number of clearly superior lines. Ranking, redundancy suppression and line-quality thresholds need further validation before treating the displayed set as a concise shortlist.

### 2. The current third-touch metric is not an independent validation result

The configured policy requires at least one independent contact episode between the two anchors. The engine therefore marks a qualifying candidate as `THIRD_TOUCH_CONFIRMED` when it becomes available if that inter-anchor contact is present. Consequently, all 43,423 rolling candidate-line lifecycles in this report contain that event.

This is a consequence of the admission rule, not evidence that the line later received a successful third retest. Future reporting must separate:
- inter-anchor contact evidence used to qualify a candidate;
- post-availability contacts;
- confirmed holds;
- close-through invalidations;
- subsequent reclaim events.

### 3. Pivot strength materially changes candidate geometry

Full-history diagnostics across six series:

| Pivot strength | Total pivots | Candidate line pairs | Selected lines |
|---|---:|---:|---:|
| 2 | 29,177 | 173 | 48 |
| 3 | 21,332 | 162 | 48 |
| 5 | 13,842 | 123 | 47 |

The pivot setting changes the candidate pool materially, but this replay does not identify an optimal strength. That requires independent chart labels and out-of-sample evaluation.

### 4. Lifetime expiry is censored in rolling windows

The rolling report records zero expiry events. This must not be interpreted as lines never expiring. Candidate generation is bounded by recent pivot retention and maximum anchor age; a candidate can disappear from that bounded candidate set before the configured line-lifetime boundary. The replay code explicitly treats this disappearance as censored, not as a terminal expiry event. Full-history summaries do show expiry events under some parameter settings.

## Integrated application verification

The integrated B2 workflow passed all eight module test suites:

| Module | Deterministic tests |
|---|---:|
| B2-A | 21/21 |
| B2-B | 21/21 |
| B2-C | 34/34 |
| B2-D | 21/21 |
| B2-E | 24/24 |
| B2-F | 30/30 |
| B2-G | 30/30 |
| B2-H | 33/33 |
| **Total** | **214/214** |

The workflow also passed source/inline parity checks for the eight embedded analytic modules and a separate B2-H parity check.

Browser integration fixture:
- B2 pipeline status: `VALID`, causal evidence `COMPLETE`, decision authority `READ_ONLY_NO_SIGNAL`.
- Trendline layer attached and rendered eight lines in the fixture (four supports, four resistances).
- Browser page errors: 0.
- Mobile viewport width: 390 px; chart width: 352 px; horizontal overflow: false.
- MTF remains unavailable in the fixture because live provider-time spread calibration is not accepted.
- Entry Readiness produced zero trade candidates in this fixture. This is not a historical trading backtest and not evidence of signal accuracy.

## Decision

**B2-H passes its current deterministic, integration, prefix-invariance and descriptive historical-replay checks. It is not approved as a proven trading signal component.**

Still unproven:
1. Precision/recall of support and resistance lines against independent human-labelled charts.
2. Whether selected lines are materially better than rejected candidates.
3. Whether touches, holds, breaks and reclaims predict subsequent price behavior.
4. Whether B2-A through B2-G maintain acceptable detection quality over the complete historical dataset. Existing prior audits are partial for B2-D/E and do not close this gap.
5. Any LONG/SHORT accuracy, win rate, expectancy, drawdown or profitability after fees/slippage.

Next validation should create an independent, blinded chart-label dataset, compare selected and rejected candidates against it, then test breakout/retest outcomes on untouched chronological periods. Do not loosen filters or tune parameters against the same evaluation periods.

## Scope protection

Only the B2-H feature branch and its workflow configuration were changed for this test run. `main` was not modified. No PR was merged.
