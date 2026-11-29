# R2 — frozen production baseline causal replay findings

Date: 2026-11-29  
Status: initial replay superseded; corrected rolling-window replay pending CI.

## Important correction

The first R2 run (workflow 46272758604) completed and passed its internal checks, but a subsequent source audit found that its EMA calculations used the full archive history. The main application does not do that: it requests 400 raw Bybit kline rows, then excludes the forming candle from the closed-candle analysis input. The expected main-chart input is therefore 399 trailing closed candles at the historical cutoff.

The first run's performance figures are withdrawn as an exact reproduction of the production app. Do not use those figures to judge the current production baseline.

## Corrected protocol

The replay code now recalculates EMA20/EMA50/EMA200/ATR14 from the trailing 399 closed candles at every cutoff, matching the main app's 400-row raw request after forming-candle exclusion. The volume ratio uses the same latest closed candle and preceding 20 closed candles.

New regression coverage:
- verifies the production raw request / closed-candle window contract (400 raw / 399 closed);
- changes a candle older than the rolling window and verifies that the current prediction does not change;
- keeps three prefix-invariance checks per symbol/timeframe;
- seals prediction-only files before future labels are joined.

## Pending validation

The corrected replay must pass the new GitHub Actions run, produce a new artifact, and have its per-series and aggregate metrics reviewed before this document is replaced with final findings.

## Unchanged limitations

The pinned archive is `mestoness/btc-eth-candles-history` at commit `9ca04178df06ce649f00779a49e11094fe5b1c70`, ending 2025-12-05. It overlaps prior project research and is not an independent blind holdout or a current 2026 regime test. No fees, spread, slippage, funding, fills, leverage, sizing, liquidation, drawdown or expectancy are modeled. No profitability claim is made.
