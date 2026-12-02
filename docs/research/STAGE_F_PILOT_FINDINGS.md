# F1/F2 exploratory pilot disposition and dense event protocol

Exact initial run: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46888476567 (5/5 jobs succeeded). 25 symbols, 75 series, 598 checksum-verified monthly archives, 436726 hourly candles, 21643 sampled snapshots, 42305 strict two-sided pivot comparisons, 981 ties excluded, zero pivot or timestamp mismatches, zero coordinator blocks/exceptions. TON: missing Jan/Feb 2024; WIF partial early 2024. Source Binance USD-M, synthetic B1 envelope, 2025 descriptive evaluation with 2024 warmup. No independent blind holdout. Per-engine status data retained in original artifacts.

| TF | n | B2-C correct | EMA200 correct | Always up correct | B2-C mean gross bps |
|---|---:|---:|---:|---:|---:|
|1h|16825|48.32%|47.01%|49.88%|-4.44|
|4h|4200|47.26%|50.33%|47.88%|-15.32|
|1d|618|36.89%|48.06%|52.75%|-219.29|
|All|21643|47.79%|47.69%|49.57%|-12.69|

No directional advantage demonstrated; do not infer trading win rates from state. Prior pilot used the immediate next bar open, which occurs 500ms before modeled availability, so treat outcomes as descriptive, not executable. Fix for new experiment: first full hourly open strictly after availability. No production changes. All statuses VALID only for coordinator, not every optional module. No statistical independence across instruments/timeframes.

## Dense 4H event pilot v1 (exploratory)
Fixed before observing this event-specific result: use same 25 instrument universe and 2025 evaluation. Evaluate every eligible 4h close using production coordinator and policies, 400 contiguous closed bars. Event types: B7 confirmed BREAKOUT_RETEST linked to BULLISH_BOS or BEARISH_BOS, confirmation availability exactly current cutoff; separate research-only zone reaction from previous snapshot's nearest active support/resistance, current candle intersects prior zone and closes beyond favorable boundary with directional body. No claim that second rule is a production B7 signal. Same-direction candidates on one bar collapse; opposite directions excluded. Nonoverlapping planned horizon per symbol and type, no outcome-based selection. Report raw counts and skipped candidates. Entry at first complete hourly open after availability, ATR = mean last 14 true ranges on closed 4h candles, SL 1 ATR, TP 2 ATR, 192 hourly bars (48 4h bars) from entry. Resolve via 1h OHLC; same-bar ambiguity conservative SL, gaps through stop priced at open, favorable gaps at target, timeout mark at last close. Gross and net R at 0/16/32bps round-trip notional scenarios, not actual funding/slippage or a portfolio simulation. No liquidation model. Predictions sealed before outcome scoring, separate artifacts. No probability publication or strategy admission. Compare on independent later data and OKX; matched controls, funding, uncertainty, full MTF and directional decision validation remain open.
