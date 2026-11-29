# Directional Blind Historical Test: 2025 ETHUSDT Results

**Run:** [GitHub Actions 46238985816](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46238985816)  
**Artifact:** [directional-blind-test-2025-eth-46238985816](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46238985816/artifacts/15301486455)  
**Candidate commit:** `f5b6c29b52f19db2ddf5b535ad36117a8cff00a2`  
**Status:** completed independent asset-specific research experiment; no production promotion.

## Protocol

- Instrument: ETHUSDT, Binance USD-M perpetual archive.
- Primary timeframe: 1H; context: 4H and 1D, only candles closed by the 1H cutoff.
- Data integrity: 27 checksum-verified monthly archives per timeframe; 19,752 continuous 1H candles, 4,938 4H candles, 823 daily candles.
- Warm-up: 2023-10-01 to 2023-12-31.
- Training: 2024-01-01 to 2024-12-31.
- Calibration: 2025-01-01 to 2025-03-31.
- Blind holdout: 2025-04-01 to 2025-12-31.
- Frozen model: same v0.1 19-feature schema, model hyperparameters, label band ±0.5 ATR, horizons and sampling cadence as BTC.
- ETH was trained and calibrated separately. BTC labels or model weights were not transferred.
- Holdout predictions and model artefacts were sealed before future holdout closes were joined for evaluation.

## Results

| Horizon | Accuracy | Balanced accuracy | Directional coverage | Directional accuracy when UP/DOWN |
|---|---:|---:|---:|---:|
| 5h | 38.48% | 37.82% | 36.06% | 42.02% |
| 10h | 40.00% | 34.65% | 100.00% | 40.00% |
| 20h | 45.59% | 36.05% | 100.00% | 45.59% |

### Baseline comparison

| Horizon | Model accuracy | Training-majority accuracy | EMA200 baseline accuracy |
|---|---:|---:|---:|
| 5h | 38.48% | 34.85% | 33.64% |
| 10h | 40.00% | 41.21% | 36.06% |
| 20h | 45.59% | 43.77% | 35.56% |

Model accuracy block-bootstrap intervals:
- 5h: 33.64%–42.73%
- 10h: 35.76%–44.55%
- 20h: 40.73%–50.76%

The baseline values lie inside the corresponding model intervals. This is not evidence of a reliable edge.

## Main failure modes

1. **Neutral-class collapse at longer horizons.**
   - 10h: 0 neutral predictions despite 81 actual neutral outcomes.
   - 20h: 0 neutral predictions despite 58 actual neutral outcomes.
2. **Weak directional recall at 5h.**
   - The model predicted 60 DOWN and 59 UP outcomes versus 95 actual DOWN and 120 actual UP outcomes.
   - DOWN recall was 23.16%; UP recall was 23.33%.
   - It predicted 211 NEUTRAL outcomes, with 66.96% neutral recall.
3. **Weak directional quality.**
   - 10h directional accuracy was 40.0%, below the training-majority baseline accuracy of 41.21%.
   - 20h model accuracy exceeded majority by only 1.82 percentage points.
4. **No stable evidence across horizons.**
   - The best-looking horizon changes depending on whether raw accuracy, balanced accuracy or directional coverage is prioritized.

## Interpretation

The independent ETH replication confirms that the v0.1 indicator-only model has the same structural weakness seen on BTC: it does not reliably distinguish NEUTRAL from directional movement at 10/20 hours. The problem is not specific to one asset.

This is not a cross-asset transfer test: ETH had its own separately fitted model. It is also not a PnL backtest. The model does not yet demonstrate reliable directional advantage on either BTC or ETH.

## Boundaries

- Binance archive, not live Bybit feed.
- Close-to-close directional labels only; no intrabar path.
- No fills, fees, funding, spread, slippage, leverage, sizing, liquidation, expectancy or drawdown.
- No production LONG/SHORT/WAIT changes.
