# Shadow Impulse Policy Sensitivity — 2026-11-29

## Objective
Determine whether the current Market Impulse Event policy's low SUPPORTS / CONFLICTS frequency is driven by the three-bar window or by its displacement, range-expansion, volume-expansion and directional-pressure thresholds.

This is research-only. No policy variant is selected for production.

## Frozen context
- Data source: Binance official public USD-M futures archive.
- Each downloaded ZIP is checked against its published SHA-256 checksum.
- Symbols: BTCUSDT and ETHUSDT.
- Timeframes: 1H, 4H and 1D.
- 260 closed-candle lookback per snapshot; sample every closed candle.
- The B2-E breakout-quality context window is also fixed at 260 bars for every policy, so the impulse variant is the only changing analytical input.
- Same B7 setup candidates, Market Regime v1, B2-D zone context and B2-E breakout quality are held constant across all variants.
- Only the Market Impulse Event policy changes.
- Shadow Decision Engine is run with the default zone thresholds (0.35 / 0.75 ATR).

## Policy grid
Seven policies:
1. Baseline 3-bar: exact current production-research policy values, no overrides.
2. Strict 3-bar: higher displacement, range, volume and directional-pressure requirements.
3. Balanced 3-bar: moderate reductions to those thresholds.
4. Lenient 3-bar: lower thresholds, used only as a sensitivity boundary.
5. Baseline 5-bar: same threshold values as baseline, but a five-bar event window.
6. Balanced 5-bar: moderate thresholds with a five-bar window.
7. Lenient 5-bar: lower thresholds with a five-bar window.

Exact numeric overrides are embedded in the replay script and copied into the report for reproducibility.

## Measurements
- Event classification and direction counts per snapshot.
- Candidate-level impulse alignment, regime alignment and combined alignment pair.
- Shadow-state counts and transitions from the baseline policy.
- Reason-code counts.
- Direction-adjusted forward close returns at 5, 10 and 20 bars, normalized by pre-cutoff ATR, grouped by Shadow state, impulse alignment, alignment pair, retest assessment, zone state and impulse event classification.
- All policies receive identical snapshots and B7 candidates.

## Causality
- Only candles closed at the analysis cutoff are used to construct inputs.
- The impulse event's end close time must not exceed the snapshot cutoff.
- Future candles are accessed only after the decision is computed, for descriptive outcome labels.
- Policy variants do not affect B7, regime, zone or breakout-quality inputs.

## Interpretation limits
- Dense snapshots overlap; candidate appearances are not independent.
- The archive is Binance USD-M, not the current live Bybit provider configured in the app.
- B1 is a synthetic VALID wrapper after CSV integrity checks, with a fixed 500ms research lag.
- Forward close returns are not trades or PnL; no entry/exit, fee, funding, slippage, leverage, position size or drawdown simulation exists.
- A higher impulse-confirmation rate is not a quality improvement by itself.
- The grid is not optimization. Do not choose thresholds from positive-return rate or classification volume alone.
- Production baseline remains unchanged until separate calibration, out-of-sample validation and user acceptance.
