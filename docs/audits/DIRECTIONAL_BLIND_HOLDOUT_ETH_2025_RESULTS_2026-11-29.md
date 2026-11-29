# ETH 2025 Blind Holdout Results

Date: 2026-11-29

## Reproducibility
- Workflow run: `46239403970`
- Commit: `17bcab21ae9947bd0fa0661fb3234aec2ff3211a`
- Artifact: `directional-blind-test-2025-eth-46239403970`
- Artifact SHA-256: `a31c64a15247ae741cc2335713af3041a38541a919b0e09b664d546a1759ca6c`
- Holdout seal SHA-256: `55d1c6d8754e0ca3972db3338daa77d928caaad234663b0628b99fbdc140e111`
- 81 official Binance USD-M monthly archive ZIPs, all checksum verified.
- Continuous candles: 19,752 1H; 4,938 4H; 823 1D.
- Train Jan-Dec 2024; calibrate Jan-Mar 2025; blind holdout Apr-Dec 2025.
- Training samples: 1,756 / 1,755 / 1,753; calibration samples: 431 / 430 / 428.
- Holdout samples: 330 / 330 / 329 at 5 / 10 / 20 bars.
- Calibration temperatures: 2.45 / 0.95 / 0.90, all inside the fixed search range.

## ETHUSDT results

| Horizon | Model accuracy | Balanced accuracy | Directional coverage | Directional accuracy | Majority accuracy | EMA200 accuracy |
|---|---:|---:|---:|---:|---:|---:|
| 5 bars | 38.5% | 37.8% | 36.1% | 42.0% | 34.8% | 33.6% |
| 10 bars | 40.0% | 34.7% | 100.0% | 40.0% | 41.2% | 36.1% |
| 20 bars | 45.6% | 36.1% | 100.0% | 45.6% | 43.8% | 35.6% |

Block-bootstrap 95% accuracy intervals (block size 5, 500 iterations):
- H5: 33.6%–42.7%
- H10: 35.8%–44.5%
- H20: 40.7%–50.8%

Class distribution confirms the same long-horizon neutral collapse seen on BTC:
- H10: 81 actual NEUTRAL outcomes, but 0 NEUTRAL predictions.
- H20: 58 actual NEUTRAL outcomes, but 0 NEUTRAL predictions.
- H5 overpredicts NEUTRAL (211 predictions versus 115 actual outcomes).

## BTC versus ETH

Both assets were trained and evaluated separately with the same frozen model family and split. This is not a cross-asset transfer test.

| Asset | H5 accuracy | H10 accuracy | H20 accuracy | H10 neutral predictions | H20 neutral predictions |
|---|---:|---:|---:|---:|---:|
| BTCUSDT | 40.0% | 43.3% | 46.2% | 5 / 330 | 0 / 329 |
| ETHUSDT | 38.5% | 40.0% | 45.6% | 0 / 330 | 0 / 329 |

The same weakness appears on both assets: the model almost always commits to UP or DOWN at 10/20 bars, even when the actual outcome is neutral. It is not a BTC-only data quirk.

## Decision
- The v0.1 directional probability model is not ready for production on either BTC or ETH.
- It does outperform EMA200 in overall accuracy, but it does not consistently beat the rolling/majority class baseline and has weak balanced accuracy.
- The next model version must add an explicit, calibration-only abstention/WAIT policy. Thresholds must be fixed on a new calibration window and evaluated on a fresh sealed 2026 holdout.
- Do not use the already opened 2024/2025 holdouts for further tuning.
- Do not treat this as a PnL backtest. No fees, spread, slippage, funding, leverage, sizing, liquidation or drawdown are modeled.
- No production signal or app code is changed by this experiment.
