# Directional Probability Engine: ETH 2025 Independent Blind Holdout

**Status:** preregistered research protocol.
**Branch:** `research/directional-blind-test-2025-eth-2026-11-29`
**Model:** `directional-softmax-logistic-v0.1`; feature set, labels, optimizer, hyperparameters and sampling cadence unchanged.
**Production impact:** none.

## Split
- Warm-up: 2023-10-01 to 2023-12-31.
- Training: 2024-01-01 to 2024-12-31.
- Calibration: 2025-01-01 to 2025-03-31.
- Blind holdout: 2025-04-01 to 2025-12-31.

## Source and timing
Official Binance USD-M ETHUSDT monthly klines with per-archive SHA-256 verification. 1H is the decision clock; 4H and 1D context are included only after their candles are fully closed at the 1H decision cutoff. Future prices are used only after predictions and model artefacts have been sealed.

## Frozen rules
Use the same ±0.5 ATR labels, 5/10/20-bar horizons, train/calibration sampling cadence, model hyperparameters and calibration search grid as the BTC 2025 experiment. The only model metadata correction is the boundary-hit calibration status flag; prediction logic remains unchanged. No threshold, feature or model tuning is allowed after opening the ETH holdout.

## Evaluation
Report accuracy, balanced accuracy, per-class precision/recall/F1, directional coverage, directional accuracy, majority and EMA200 baselines, monthly breakdown, Brier/log loss and block-bootstrap accuracy intervals. BTC results are not used to tune ETH parameters.

This is not a PnL backtest and does not model fees, spread, slippage, funding, leverage, sizing, liquidation or drawdown. It tests ETH only and does not establish cross-asset transfer from BTC because a separate ETH model is fitted.
