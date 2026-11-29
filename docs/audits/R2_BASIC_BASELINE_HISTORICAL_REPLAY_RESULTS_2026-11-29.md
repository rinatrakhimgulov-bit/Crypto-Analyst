# R2 — production baseline historical replay results

**Date:** 2026-11-29  
**Status:** exact-head replay and report validation passed. Draft cumulative PR #97; not merged.  
**Workflow:** [Basic Baseline Historical Replay #73](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46273682915)  
**Artifact:** `basic-baseline-historical-replay-46273682915` (artifact ID `15315232308`; includes JSON report, metadata and six normalized OHLCV CSVs; SHA-256 digest `bffded7d866acda8f35a7b7e999ea9562c2a000d2c7f2400bf8a0bc1cab8b980`).

## Dataset and protocol

- 71,520 closed-candle decision snapshots.
- BTCUSDT and ETHUSDT, each on 1H, 4H and 1D.
- Scored history starts 2023-09-29/30 UTC and ends 2026-11-08 to 2026-11-27 depending on timeframe. The final 20 bars per series were reserved for forward labels.
- 400 warm-up bars; the production engine received exactly 400 candles per snapshot, matching the main chart's explicit `fetchMarketSnapshot(..., 400)` call.
- Official Binance USD-M monthly/daily archives. 65–78 archives per series; zero missing archives; SHA-256 checksums passed; no gaps, duplicates or off-grid rows.
- 500 ms finality lag. Decision inputs contain only candles closed by the snapshot cutoff.
- The actual production `BasicAnalyticsEngine` was extracted from the candidate HTML and executed in an isolated VM. The R1 diagnostic independently reconstructed every result.
- Synthetic B1 VALID wrapper after archive integrity/schema checks. This is not a live Bybit/B1 replay.

## Integrity result

| Check | Result |
|---|---:|
| Snapshots | 71,520 |
| Decision parity mismatches | **0** |
| Future-prefix violations | **0** |
| Missing archive files | **0** |
| Signal appearances | 17,698 |
| Consecutive same-direction episodes | 7,810 |

The historical replay is causally constructed and the actual production decision path was exercised. This validates the replay and its decision reconstruction, not the predictive quality of the rule.

## What the production rule actually did

| Decision | Count | Share |
|---|---:|---:|
| LONG | 9,163 | 12.81% |
| SHORT | 8,535 | 11.93% |
| WAIT | 53,822 | 75.26% |

Directional signal coverage was 24.75% of snapshots.

Primary WAIT reasons:

| Primary reason | Count | Share of WAIT |
|---|---:|---:|
| Volume below confirmation threshold | 31,396 | 58.3% |
| EMA20 not below EMA50 | 11,231 | 20.9% |
| EMA20 not above EMA50 | 11,195 | 20.8% |

This confirms that the current production decision is still a narrow EMA20 position/slope + EMA20/EMA50 alignment + volume-ratio rule. EMA200, B2 structure, support/resistance, regime, impulse, B7, Shadow and Entry Readiness do not feed that LONG/SHORT decision.

## Directional outcome results

A positive rate is the share of directional calls whose direction-adjusted close-to-close return was positive at the stated horizon. Returns are normalized by ATR14 at the decision snapshot. These are not trade returns or probabilities.

### Overall results, all six series

| Evaluation set | 5 bars | 10 bars | 20 bars |
|---|---:|---:|---:|
| Raw signal appearances | 47.42% | 47.10% | 47.69% |
| First signal per consecutive episode | 47.66% | 46.97% | 47.56% |
| Greedy non-overlapping episodes | 47.33% | 46.98% | 46.60% |
| EMA50 baseline | 47.92% | 48.16% | 48.42% |
| Production-window EMA200 baseline | 49.07% | 49.19% | 49.00% |
| Causal full-history EMA200 baseline | 48.93% | 49.08% | 48.90% |

The existing LONG/SHORT rule is below 50% on every aggregate horizon and underperforms the simple EMA200 directional baseline. The EMA200 baseline is also below 50%, so this does not establish a profitable alternative; it shows that the added EMA20-slope/volume conditions did not improve directional hit rate in this sample.

### 10-bar results by asset and timeframe

| Series | Signal coverage | Raw n | Raw positive | Raw median ATR | Non-overlap n | Non-overlap positive | Non-overlap median ATR |
|---|---:|---:|---:|---:|---:|---:|---:|
| BTC 1H | 24.38% | 6,756 | 47.28% | -0.137 | 1,433 | 47.52% | -0.136 |
| ETH 1H | 23.94% | 6,633 | 45.91% | -0.172 | 1,463 | 45.45% | -0.183 |
| BTC 4H | 25.91% | 1,791 | 49.53% | -0.018 | 417 | 48.68% | -0.068 |
| ETH 4H | 26.34% | 1,821 | 46.07% | -0.129 | 422 | 45.73% | -0.163 |
| BTC 1D | 30.57% | 347 | 48.70% | -0.045 | 72 | 51.39% | +0.387 |
| ETH 1D | 30.84% | 350 | 57.43% | +0.249 | 67 | 61.19% | +0.402 |

The daily ETH subset is the only clear positive pocket in this replay. It is not enough to promote a rule: the non-overlapping sample is only 67 events at 10 bars, and the same 2023–2026 period has already been opened in prior research. It is development evidence, not blind validation. BTC daily does not show the same result; 1H and 4H are mostly weak or negative.

## Verdict

**The current production LONG/SHORT/WAIT baseline has no demonstrated general directional edge in this replay.** It is technically reconstructable, but its aggregate hit rates are below 50%, and simple EMA200 direction performs better. The positive ETH 1D subset deserves a separate hypothesis test, not a production rule.

The application is not empty: it calculates and projects substantial technical context, and the B2 integration suite verifies pivots, structure events, zones and retest lifecycles. But those richer modules are not currently connected to the production direction decision. The baseline decision engine remains simplistic.

## Limitations

- This is development data. Prior 2025 directional and 2026 Technical Vision/recent replay windows have already been opened.
- No bootstrap confidence intervals, statistical significance testing or independent holdout.
- Binance USD-M archive data, not live Bybit candles; synthetic B1 quality wrapper.
- Close-to-close ATR-normalized outcomes only. No entry execution, spread, fees, slippage, funding, latency, fills, leverage, sizing, liquidation, drawdown or expectancy.
- No claim of profitability.

## Next gate: R3 feature ablation

Do not replace the production rule by intuition. Evaluate one causal feature family at a time against the frozen baseline: EMA200 filter, confirmed market structure, support/resistance distance, breakout/retest state, regime and MTF alignment. Use the same development replay only to select hypotheses. Freeze the resulting candidate before a genuinely untouched future holdout is collected and evaluated.
