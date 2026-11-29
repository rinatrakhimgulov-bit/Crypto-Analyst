# Directional Blind Holdout Results: 2024 and 2025

Date: 2026-11-29

## Executive result

The first two sealed directional experiments do not establish a robust directional edge. The 2025 model is better than the EMA200 baseline on overall accuracy at all three horizons, but it does not consistently beat the majority-class baseline, its balanced accuracy remains low, and it nearly eliminates NEUTRAL predictions at 10/20 bars. It is not suitable for production LONG/SHORT/WAIT decisions.

## 2024 blind holdout

- Run: GitHub Actions `46233306011`
- Commit: `6a95c3ef66a8236ba923db40bb985bac08892f38`
- Artifact: `directional-blind-test-2024-46233306011`
- Artifact SHA-256: `c87d6bd27815639d5bf8e95469e32d89505199409cd63acc0d07566686994f0a`
- Holdout seal SHA-256: `7b5ef6534f67f9dda903f1b8f7c9ceecb2672b1e29db4c9cabe3fbfa4183835a`
- BTCUSDT only; Binance USD-M official monthly archives.
- Train: Jan-Apr 2024; calibrate: May-Jun 2024; blind holdout: Jul-Dec 2024.
- Holdout samples: 221 / 221 / 220 at 5 / 10 / 20 bars.

| Horizon | Model accuracy | Balanced accuracy | Directional coverage | Majority accuracy | EMA200 accuracy |
|---|---:|---:|---:|---:|---:|
| 5 bars | 39.8% | 38.7% | 64.7% | 33.5% | 26.7% |
| 10 bars | 32.6% | 28.5% | 96.8% | 40.7% | 35.7% |
| 20 bars | 43.2% | 31.9% | 100.0% | 46.8% | 40.9% |

The H5 and H10 calibration search both selected the maximum temperature (3.0). The original report incorrectly labelled these as calibrated. They must be interpreted as calibration search-boundary hits, not successful calibration. The 2025 experiment corrects this status reporting.

## 2025 independent blind holdout

- Run: GitHub Actions `46238309658`
- Commit: `486d4c2890ac70c12bad52e091e1d6f6d3af1060`
- Artifact: `directional-blind-test-2025-46238309658`
- Artifact SHA-256: `bc1dd220a84c50a8d3fd738a6a718db4ab64bae9b3ce76208c60070d118c28b1`
- Holdout seal SHA-256: `61f020a8db84870ab29e894ff2c7ffd205d1fd035b6da0709f6ea23682a0bac6`
- BTCUSDT only; 81 official Binance USD-M monthly archive ZIPs, all checksum verified.
- Continuous candles: 19,752 1H; 4,938 4H; 823 1D.
- Train: Jan-Dec 2024; calibrate: Jan-Mar 2025; blind holdout: Apr-Dec 2025.
- Training samples: 1,756 / 1,755 / 1,753; calibration samples: 431 / 430 / 428.
- Holdout samples: 330 / 330 / 329 at 5 / 10 / 20 bars.
- Calibration temperatures: 1.30 / 0.65 / 0.85; all optima were inside the fixed search range.

| Horizon | Model accuracy | Balanced accuracy | Directional coverage | Directional accuracy | Majority accuracy | EMA200 accuracy |
|---|---:|---:|---:|---:|---:|---:|
| 5 bars | 40.0% | 38.6% | 51.5% | 38.2% | 35.2% | 34.8% |
| 10 bars | 43.3% | 34.5% | 98.5% | 44.0% | 44.2% | 37.0% |
| 20 bars | 46.2% | 35.9% | 100.0% | 46.2% | 45.3% | 39.2% |

Block-bootstrap 95% accuracy intervals (block size 5, 500 iterations):
- H5: 35.2%–45.2%
- H10: 38.5%–49.1%
- H20: 41.3%–51.7%

For context, a uniform three-class probability forecast has expected log loss 1.0986 and multiclass Brier score 0.6667. The model's scores are modestly better (log loss 1.089 / 1.034 / 1.002; Brier 0.660 / 0.626 / 0.610), but these are not strong probability scores. The intervals overlap the majority-class accuracy at H10 and H20. They are not paired significance tests against baselines and do not establish superiority.

## Confirmed weaknesses

1. **Neutral-class collapse at longer horizons.** In 2025, the model predicted NEUTRAL only 5/330 times at H10 and 0/329 at H20, despite 61 and 48 actual neutral outcomes respectively. This is a material decision-quality defect.
2. **Directional precision remains weak.** Directional accuracy was 38.2%, 44.0% and 46.2%. None is a dependable standalone directional signal.
3. **Majority baseline remains competitive.** The model was slightly below majority accuracy at H10 and only 0.9 percentage points above it at H20.
4. **Calibration scores remain close to weak/no-skill references.** 2025 log loss was 1.089 / 1.034 / 1.002 and Brier score 0.660 / 0.626 / 0.610. Temperature calibration inside its search range does not by itself prove reliable probabilities.
5. **Scope is narrow.** BTC only, Binance historical archives, one model family. No ETH/SOL cross-asset generalization, no live Bybit feed validation, no executable trade or PnL simulation.

## Decision and next research step

- Do not connect this model to production LONG/SHORT/WAIT.
- Do not tune against the already opened 2024 or 2025 holdouts.
- Develop a new version with an explicit abstention/WAIT policy using only a new training and calibration window.
- Use a fresh, sealed 2026 holdout for that new version. Pre-register the split and thresholds before opening its future labels.
- Add ETH as a separate validation instrument or as a pre-registered cross-asset test, not as an after-the-fact rescue of BTC results.
- Keep directional assessment separate from trade opportunity and Entry Readiness. A directional estimate is not an executable setup.

Neither experiment is a PnL backtest. Fees, spread, slippage, funding, leverage, position sizing, liquidation and drawdown were not modeled.
