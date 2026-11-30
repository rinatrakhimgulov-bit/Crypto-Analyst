# Stage B blinded structure annotation protocol — 2026-11-30

## Purpose

Create independent human labels for B2-A/B/C/D/E on BTCUSDT and ETHUSDT across 1H, 4H and 1D. The workbench intentionally hides every model output. It is not a strategy backtest.

## Sample

- 32 windows: 6 each on 1H and 4H, 4 each on 1D, for each asset.
- Each window shows 260 closed candles ending at its exact analysis cutoff.
- Windows are deterministic and spread through the available Binance USD-M archive.
- Each normalized source CSV is SHA-256 recorded in the metadata and answer key.
- The answer key is uploaded as a separate artifact and must remain unopened until manual annotations are frozen.

## Labels to record

1. Overall structure: UP, DOWN, RANGE, TRANSITION, UNESTABLISHED, UNCLEAR.
2. Swing highs and swing lows as candle indices (0–259).
3. One key structure event: NONE, BULLISH_BOS, BEARISH_BOS, BULLISH_CHOCH, BEARISH_CHOCH, UNCLEAR, with candle index.
4. Support and resistance as price intervals, not single lines.
5. Breakout/retest: NONE, BULLISH_BREAKOUT, BEARISH_BREAKOUT, SUCCESSFUL_RETEST, FAILED_RETEST, WAITING_RETEST, FALSE_BREAKOUT, UNCLEAR, with candle index.
6. Confidence 1–5, reviewer initials and notes.

A reviewer should label the visible price structure, not guess what the model expects. If multiple pivots or events are equally plausible, record them in the notes and use UNCLEAR where the primary label cannot be defended.

## Scoring after annotations are frozen

- B2-A: pivot precision/recall within a predeclared candle tolerance; report high and low separately and report availability delay.
- B2-B: sequence label agreement and transition timing; count superseded and ambiguous pivots separately.
- B2-C: BOS/CHoCH precision/recall, close-confirmation timing, false breaks and missed events.
- B2-D: zone overlap/IoU or normalized boundary deviation, role agreement, first-visible timing and duplicate/split/merge episodes.
- B2-E: breakout/retest lifecycle agreement, false/failed/successful retest confusion, and outcomes after the human-confirmed retest event.
- Report each symbol/timeframe separately. Do not treat 32 windows as independent if they overlap in time.

## Controls and limitations

- No candle after the analysis cutoff is embedded in the workbench.
- The answer key is separate from the blinded charts.
- The B1 archive wrapper in the answer-key run is synthetic; it does not prove live B1 admission.
- Binance USD-M is a different provider/venue from the app's current Bybit live feed.
- 32 windows are a pilot annotation pack, not enough to certify all modules or all market regimes.
- Do not tune policies on this pack and then report the same pack as independent holdout.

Manual annotations have not yet been collected. Until they are frozen and scored, B2-A/B/C/D/E remain NOT YET VALIDATED or NEEDS IMPROVEMENT as recorded in the evidence ledger.
