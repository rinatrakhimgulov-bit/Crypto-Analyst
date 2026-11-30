# Stage B blinded structure annotation protocol — 2026-11-30

## Purpose

Create independent human labels for B2-A/B/C/D/E/H/I on BTCUSDT and ETHUSDT across 1H, 4H and 1D. The workbench hides model outputs. It is not a strategy backtest and does not ask annotators to predict future price.

## Sample

- 64 windows total: 32 from Bybit USDT-M and 32 from Binance USD-M.
- Per venue: 6 windows each on 1H and 4H, 4 on 1D, for each asset.
- Each window shows 260 closed candles ending at its exact analysis cutoff.
- Windows are deterministic and spread through each venue's available archive.
- Each normalized source CSV is SHA-256 recorded in metadata and the sealed answer key.
- Bybit and Binance are separate provider/venue samples. Report them separately; do not pool them as if they were one source.
- The answer key is uploaded as a separate artifact and must remain unopened until manual annotations are frozen.

## Labels to record

1. **Overall structure:** UP, DOWN, RANGE, TRANSITION, UNESTABLISHED, UNCLEAR.
2. **Swing highs and lows:** candle indices (0–259).
3. **Key structure event:** NONE, BULLISH_BOS, BEARISH_BOS, BULLISH_CHOCH, BEARISH_CHOCH, UNCLEAR, with candle index.
4. **Support and resistance:** price intervals, not single lines.
5. **Breakout/retest:** NONE, BULLISH_BREAKOUT, BEARISH_BREAKOUT, SUCCESSFUL_RETEST, FAILED_RETEST, WAITING_RETEST, FALSE_BREAKOUT, UNCLEAR, with candle index.
6. **Trendline/ray anchors:** all visible RISING_SUPPORT, FALLING_SUPPORT, RISING_RESISTANCE and FALLING_RESISTANCE rays, each as two candle indices. Enter multiple rays separated by semicolons.
7. **Trendline status:** NONE, VALID_SUPPORT, VALID_RESISTANCE, BOTH, WICK_ONLY_TEST, CLOSE_BREAK, RECLAIMED, UNCLEAR; confidence 1–5.
8. **Channel types:** all observed RISING_CHANNEL, FALLING_CHANNEL and RANGE_CHANNEL labels, or NONE/UNCLEAR.
9. **Geometric formations:** all observed SYMMETRICAL_TRIANGLE, ASCENDING_TRIANGLE, DESCENDING_TRIANGLE, RISING_WEDGE and FALLING_WEDGE labels, or NONE/OTHER/UNCLEAR.
10. **Overall confidence:** 1–5, reviewer initials and notes.

A reviewer should label visible price structure, not guess what the model expects. If multiple pivots, rays, channels or formations are plausible, record each defensible instance. Use UNCLEAR where a primary label cannot be defended. A projected apex is not a future price prediction.

## Scoring after annotations are frozen

- **B2-A:** pivot precision/recall within a predeclared candle tolerance; report high and low separately and report availability delay.
- **B2-B:** sequence label agreement and transition timing; count superseded and ambiguous pivots separately.
- **B2-C:** BOS/CHoCH precision/recall, close-confirmation timing, false breaks and missed events.
- **B2-D:** zone overlap/IoU or normalized boundary deviation, role agreement, first-visible timing and duplicate/split/merge episodes.
- **B2-E:** breakout/retest lifecycle agreement, false/failed/successful retest confusion, and outcomes after the human-confirmed retest event.
- **B2-H:** ray precision/recall by all four orientations, anchor-index deviation, anchor-price deviation normalized by ATR, touch/wick/close-break/reclaim state agreement.
- **B2-I:** multi-label precision/recall for channels and formations, parallelism and width-drift agreement, convergence ratio, projected-apex horizon and current inside/wick/close-break state.
- Report each symbol, timeframe and venue separately. Do not treat adjacent windows or repeated appearances of the same line as independent observations.

## Controls and limitations

- No candle after the analysis cutoff is embedded in the workbench.
- The answer key is separate from the blinded charts.
- The B1 archive wrapper in the answer-key run is synthetic; it does not prove live B1 admission.
- Binance USD-M and Bybit USDT-M are different provider/venue samples; neither substitutes for the live-feed validation.
- 64 windows are a pilot annotation pack, not enough to certify all modules or all market regimes.
- Do not tune policies on this pack and then report the same pack as an independent holdout.
- B2-I is descriptive geometry only. It must not be interpreted as LONG/SHORT authority or a calibrated breakout forecast.

Manual annotations have not yet been collected. Until they are frozen and scored, B2-A/B/C/D/E/H/I remain NOT YET VALIDATED or NEEDS IMPROVEMENT as recorded in the evidence ledger.
