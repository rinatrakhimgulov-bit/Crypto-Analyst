# R2 dense recent replay — 2026-11-29

Status: completed successfully; research/regression evidence only  
Workflow run: [46235828529](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46235828529)  
Artifact: `shadow-context-dense-recent-replay-report` (artifact ID `15300465681`)  
Data captured: 2026-11-29T06:58:14Z  
Reports generated: Shadow 2026-11-29T06:58:29Z; Entry Readiness 2026-11-29T06:59:12Z

## Dataset and integrity

Source: Binance official public USD-M futures archive. Each archive ZIP was SHA-256 verified. No missing archives.

| Symbol | Timeframe | Rows incl. warmup | Evaluation bars | Date range |
|---|---:|---:|---:|---|
| BTCUSDT | 1H | 2,588 | 2,160 | 2026-08-12 to 2026-11-28 |
| BTCUSDT | 4H | 1,382 | 1,080 | 2026-04-11 to 2026-11-28 |
| BTCUSDT | 1D | 632 | 365 | 2025-03-06 to 2026-11-28 |
| ETHUSDT | 1H | 2,588 | 2,160 | 2026-08-12 to 2026-11-28 |
| ETHUSDT | 4H | 1,382 | 1,080 | 2026-04-11 to 2026-11-28 |
| ETHUSDT | 1D | 632 | 365 | 2025-03-06 to 2026-11-28 |

All six series reported zero invalid rows, duplicates, gaps and off-grid timestamps. A 260-closed-candle warmup was used. Replay sampled every available closed candle.

## Shadow Context results

- 7,650 sampled snapshots.
- 38,371 candidate appearances: 37,422 confirmed and 949 pending.
- Baseline shadow states: UNCONFIRMED 14,362; CONFLICT 17,592; WATCH 5,400; PENDING 949; ALIGNED 68.

Directional close-return outcomes for the 68 ALIGNED appearances:

| Horizon | Median directional return | Positive rate |
|---|---:|---:|
| 5 bars | −0.26132 ATR | 38.24% |
| 10 bars | −0.78831 ATR | 35.29% |
| 20 bars | −0.81799 ATR | 44.12% |

These results do not demonstrate a directional edge. Threshold sensitivity variants changed state counts but did not establish a superior policy. No threshold was promoted.

## Entry Readiness results

- 7,530 snapshots.
- 38,039 candidate appearances.
- WAIT: 38,027.
- INVALIDATED: 12.
- MANUAL_REVIEW: 0.

Shadow states among these appearances: UNCONFIRMED 14,239; CONFLICT 17,416; WATCH 5,369; PENDING 947; ALIGNED 68.

Primary reason codes:
- SHADOW_CONTEXT_NOT_ALIGNED: 37,024.
- SETUP_PENDING_CONFIRMATION: 947.
- OPPOSING_ZONE_CONTEXT_UNAVAILABLE: 56.
- CURRENT_CLOSE_REACHED_OR_CROSSED_INVALIDATION: 12.

All 68 ALIGNED appearances lacked a usable non-stale opposing zone: 56 remained WAIT because opposing-zone context was unavailable; 12 were structurally invalidated. No candidate reached MANUAL_REVIEW.

This is consistent with the earlier Entry Readiness replay result. It does not justify loosening zone freshness or structural filters: the diagnostic sensitivity is not a rerun of the B2-D state machine and does not prove a valid counterfactual.

## Interpretation

1. The current Shadow/Entry Readiness policy does not show evidence of profitable or predictive selection. In this sample, ALIGNED was not a positive-return subset.
2. The dominant bottleneck is not merely a lack of B7 candidates: the large majority fail Shadow alignment; the small ALIGNED group lacks a usable opposing structural zone or is invalidated.
3. Do not relax freshness, alignment or structural requirements based on this report alone.
4. Keep directional assessment separate from entry readiness. A future direction model must be validated independently and may express a directional lean even when no entry is ready.

## Critical limitations

- Historical B1 quality is represented by a synthetic VALID wrapper after archive OHLCV integrity checks. The live Bybit B1 validator and historical provider timestamps are not replayed.
- Binance archive data is not the application's live Bybit feed.
- Candle finality uses a fixed 500ms time-derived research lag.
- Adjacent snapshots and candidate appearances overlap and are not independent observations.
- Future candles are used only for retrospective labels, never for feature/setup construction.
- Directional close returns are descriptive, not trade PnL. No fills, fees, funding, spread, slippage, latency, leverage, sizing, liquidation, expectancy or drawdown are modeled.
- The 2025–2026 archive windows overlap the recent research/replay windows already used in PR #60 and PR #62. Treat this run as reproducibility/regression validation, not a new independent holdout.

## Final status

The workflow and report validators passed. This is not evidence to promote Shadow or Entry Readiness thresholds, not a strategy backtest, and not approval for production integration. Main, production LONG/SHORT/WAIT and GitHub Pages remain unchanged.
