# Shadow Impulse Policy Sensitivity Research — 2026-11-29

## Purpose

Determine which parts of the current Market Impulse Event policy explain the low observed impulse-confirmation frequency, without changing production behavior or choosing thresholds to maximize the number of confirmations.

The dense replay on Binance USD-M public archive produced 110 SUPPORTS, 112 CONFLICTS and 12,479 NO_CONFIRMATION candidate appearances across 2,840 closed-candle snapshots. This is a reason to inspect policy sensitivity, not evidence that the engine is defective.

## Baseline policy

- Window: 3 closed candles.
- ATR period: 14.
- Minimum displacement: 1.2 ATR.
- Minimum directional pressure: 0.67.
- Maximum adverse close-location threshold: 0.35.
- Minimum range expansion: 1.2 ATR.
- Minimum volume expansion: 1.5× prior 20-bar average.
- Strong sell-off displacement: 2.0 ATR.
- Context lookback: 10 bars.

### Specific pressure hypothesis

With a three-candle window, directional pressure is discrete in increments of one third. Two qualifying candles produce 0.666666..., which is below 0.67. Therefore, the current 0.67 threshold effectively requires all three candles to satisfy the directional close-location/body condition. A 0.66 threshold accepts two of three.

This is not automatically an error. It is an explicit, testable policy choice.

## Experimental design

Run every closed candle on the same recent Binance USD-M dataset, with a 260-bar warmup, the same B7 candidates, the same regime, breakout-quality and zone context, and identical forward-label horizons.

One-factor-at-a-time variants:
- Directional pressure: 0.66, 0.50 and 1.00.
- Displacement: 0.80, 1.00 and 1.40 ATR.
- Window: 2, 4 and 5 bars.
- Range expansion: 1.00 and 1.40 ATR.
- Volume expansion: 1.25× and 2.00×.
- Close-location threshold: 0.30 and 0.40.
- One limited interaction: pressure 0.66 plus displacement 1.00 ATR.

The 0.50 and 0.66 pressure variants should be behaviorally identical on a three-bar window because both accept exactly two or three qualifying bars. The report validator checks this invariant.

## Measurements

For each variant, record:
- Impulse classification counts per closed-candle snapshot.
- Evidence-flag counts and distributions of displacement, range expansion, pressure and volume ratio.
- B7 candidate counts and Shadow Decision state counts.
- Regime/impulse alignment counts and transitions from baseline Shadow states.
- Descriptive forward close returns in pre-cutoff ATR units at 5, 10 and 20 bars, grouped by Shadow state and impulse alignment.
- Coverage split by BTC/ETH and 1H/4H/1D.

## Causality and safety

- Only closed candles at or before the analysis cutoff may enter the impulse calculation.
- Future candles are used only for retrospective labels.
- All variants receive identical B7 candidates, regime, breakout-quality and zone context. Only the impulse policy changes.
- The replay uses a synthetic VALID B1 wrapper and fixed 500ms research finality lag.
- The dataset is Binance USD-M, not the application's current Bybit provider feed.
- No entries, exits, fees, funding, slippage, leverage, expectancy or drawdown are simulated.
- No variant is promoted to production from confirmation frequency or in-sample forward labels alone.
- No production LONG/SHORT/WAIT path, threshold, UI or auto-trading behavior is modified.

## Decision gate

The result is diagnostic. Any candidate policy requires:
1. Stable classification behavior across symbols and timeframes.
2. A plausible explanation in the underlying metric distributions.
3. Consistent outcome behavior across multiple horizons.
4. Independent out-of-sample validation on a separate period/provider.
5. A separate review and explicit acceptance before any production change.

Do not select a policy solely because it increases SUPPORTS or ALIGNED counts.
