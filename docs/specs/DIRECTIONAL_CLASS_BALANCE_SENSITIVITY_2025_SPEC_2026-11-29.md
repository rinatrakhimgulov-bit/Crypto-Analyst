# 2025 Class-Balance Sensitivity: Development Only

The 2025 April-December holdout was already opened by the first blind test. This workflow deliberately reuses it only as a development/evaluation dataset, not as a fresh blind holdout.

It compares the frozen v0.1 objective with inverse-square-root and inverse-frequency class weighting:
- class_weight_power = 0
- class_weight_power = 0.5
- class_weight_power = 1.0

All variants use the same training period (2024), calibration period (2025 Q1), feature set, label threshold, horizons and sampling. The class-weighted model is trained only on training labels; temperature is calibrated only on calibration labels. The 2025 development period is used to inspect neutral-class recall, per-class recall, balanced accuracy, coverage and accuracy.

No variant is promoted based on this development replay. A selected variant must be frozen before a separate 2026 blind holdout. The test is BTC only and is not a PnL backtest.
