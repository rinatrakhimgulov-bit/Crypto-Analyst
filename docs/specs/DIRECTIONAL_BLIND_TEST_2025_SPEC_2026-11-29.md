# Directional Probability Engine: 2025 Independent Blind Holdout

**Status:** preregistered research protocol.
**Branch:** `research/directional-blind-test-2025-11-29`
**Model:** `directional-softmax-logistic-v0.1`, with prediction features and hyperparameters unchanged from the 2024 experiment.
**Production impact:** none. No production LONG/SHORT/WAIT change, no deployment.

## Question
Does the frozen directional model generalize to a later, previously unopened BTCUSDT period after training on the full 2024 calendar year?

## Data
Official Binance USD-M BTCUSDT monthly klines, SHA-256 verified from archive checksum files:
- 1H primary decision clock.
- 4H and 1D context, only when fully closed at the 1H decision cutoff.
- Warm-up: 2023-10-01 through 2023-12-31.
- Training: 2024-01-01 through 2024-12-31.
- Calibration: 2025-01-01 through 2025-03-31.
- Blind holdout: 2025-04-01 through 2025-12-31.

## Frozen rules
The feature list, label threshold (±0.5 ATR), horizons (5/10/20 1H bars), optimizer, hyperparameters and sampling cadence remain unchanged from v0.1. Training/calibration/holdout boundaries are fixed before the holdout is opened. Holdout feature rows are generated with `includeLabels: false` and asserted to contain no forward-return label. Predictions and model artefacts plus the source manifest hash are persisted and SHA-256 sealed before future holdout closes are joined to create labels.

The only metadata correction relative to the 2024 report is that temperature calibration is marked `CALIBRATION_OPTIMUM_AT_SEARCH_BOUNDARY` when the selected temperature is the minimum or maximum of the fixed search grid. A boundary optimum is not described as successful calibration. This status correction does not change the selected temperature or model predictions.

## Evaluation
For each horizon, report class distribution, confusion matrix, accuracy, balanced accuracy, per-class precision/recall/F1, directional coverage, directional accuracy conditional on non-neutral forecasts, Brier score, log loss, calibration diagnostics, majority-class and EMA200 baselines, monthly breakdown and block-bootstrap confidence interval.

This is not a trade simulation or PnL backtest. It excludes execution, spread, slippage, fees, funding, leverage, sizing, liquidation and drawdown. It tests BTC only and does not establish cross-asset generalization.

## No tuning after opening
The 2024 blind period has already been opened and is not reused as an untouched holdout. The 2025 holdout may be used only for evaluation. Any changes to features, labels, optimizer, thresholds or model architecture after inspecting 2025 results require a new future holdout.

## Acceptance
- All archive checksums verified and candle series continuous.
- Causal 1H/4H/1D feature cutoff and prefix-invariance tests pass.
- Predictions are sealed before holdout labels are opened.
- Model is compared with simple baselines.
- No production promotion from this research result alone.
