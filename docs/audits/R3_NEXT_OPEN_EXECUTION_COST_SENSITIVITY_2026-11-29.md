# R3 — next-open execution-cost sensitivity replay

**Date:** 2026-11-29  
**Status:** exact-head workflow completed successfully; research-only; draft PR #97 remains unmerged.  
**Workflow:** [Execution Cost Sensitivity Replay #2](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46287651414)  
**Artifact:** `execution-cost-sensitivity-46287651414` (artifact ID `15320697268`; report plus pinned dataset manifest; retention through 2027-02-27).

## Purpose

R2 measured direction-adjusted close-to-close outcomes. That is useful for describing directional calls, but it assumes an entry at the already-closed signal candle price and ignores trading friction. R3 adds a stricter execution proxy without changing production decisions.

## Protocol

- Uses the same six Binance USD-M BTCUSDT/ETHUSDT series and pinned archive manifest as PR #97 R2.
- Executes the actual `BasicAnalyticsEngine` extracted from the candidate HTML on the same rolling 400-closed-candle input.
- Only the first signal in each consecutive same-direction episode is eligible.
- Entry is the **next candle open**, not the signal candle close.
- Exit is the close of the 5th, 10th or 20th candle after the signal.
- Trades are greedily non-overlapping independently for each horizon.
- Reports four round-trip cost scenarios: 0, 10, 16 and 30 basis points.
- The exact dataset manifest and HTML SHA-256 are recorded in the machine-readable artifact.

The workflow passed syntax and deterministic tests, downloaded and SHA-256-verified the official Binance USD-M archives, completed the replay, and uploaded the report.

## Results at the 16 bps round-trip scenario

Mean net return is reported in basis points per simulated unlevered trade. It is not margin ROI or account PnL.

| Series | Horizon | Trades | Win rate | Mean net return |
|---|---:|---:|---:|---:|
| BTC 1H | 5 bars | 1,960 | 37.76% | -18.14 bps |
| BTC 1H | 10 bars | 1,433 | 41.52% | -12.95 bps |
| BTC 1H | 20 bars | 1,005 | 43.38% | -6.18 bps |
| ETH 1H | 5 bars | 1,999 | 41.12% | -13.12 bps |
| ETH 1H | 10 bars | 1,463 | 41.29% | -15.07 bps |
| ETH 1H | 20 bars | 1,010 | 42.48% | -10.03 bps |
| BTC 4H | 5 bars | 603 | 43.12% | -8.92 bps |
| BTC 4H | 10 bars | 417 | 46.04% | -4.24 bps |
| BTC 4H | 20 bars | 261 | 44.44% | -3.86 bps |
| ETH 4H | 5 bars | 608 | 44.74% | -3.32 bps |
| ETH 4H | 10 bars | 422 | 44.31% | -8.94 bps |
| ETH 4H | 20 bars | 256 | 42.58% | +5.61 bps |
| BTC 1D | 5 bars | 108 | 47.22% | -6.61 bps |
| BTC 1D | 10 bars | 72 | 51.39% | +120.02 bps |
| BTC 1D | 20 bars | 45 | 53.33% | +254.87 bps |
| ETH 1D | 5 bars | 103 | 55.34% | +89.15 bps |
| ETH 1D | 10 bars | 67 | 61.19% | +225.19 bps |
| ETH 1D | 20 bars | 43 | 51.16% | +96.72 bps |

## Interpretation

1. The production baseline is consistently negative on both 1H assets under this cost scenario.
2. The 4H results are mostly negative or close to zero; one ETH 20-bar result is slightly positive and is not persuasive on its own.
3. The 1D subset is materially stronger, but contains only 43–108 trades per asset/horizon. BTC 1D at 5 bars is still negative.
4. Higher cost assumptions reduce results exactly as expected. Across all six series, the 16 bps scenario has negative weighted mean net return at 5 and 10 bars; the 20-bar aggregate is approximately flat. This aggregate mixes timeframes and must not be interpreted as one strategy.

This is a useful diagnostic: the existing baseline looks materially weaker on intraday timeframes than on the small daily subset. It does **not** establish an edge or justify a production rule change.

## Limitations

- The 10/16/30 bps values are sensitivity assumptions, not measured spread/slippage or a statement of the user's exchange fee tier.
- Historical funding is not included; it is not present in the pinned OHLCV archive.
- No order-book depth, market impact, latency, partial fills, stop/target execution, liquidation, leverage, sizing or margin ROI model.
- Entry at next candle open is more conservative than signal-candle-close entry, but it is still an idealized fill at the OHLCV open.
- Binance USD-M data and synthetic historical B1 VALID wrapper are used; this is not live Bybit execution.
- The development period has already been examined. This is not a blind holdout, and no confidence interval or statistical significance claim is made.

## Decision

**Do not change production LONG/SHORT/WAIT logic.** The next valid research step is to test the stronger daily subset as a pre-registered hypothesis on genuinely untouched future data, while separately obtaining funding and execution-cost data. The 1H baseline should not be treated as trade-ready based on this evidence.
