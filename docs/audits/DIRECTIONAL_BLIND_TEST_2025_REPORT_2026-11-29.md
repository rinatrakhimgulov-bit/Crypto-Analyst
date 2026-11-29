# Directional Blind Historical Test: 2025 BTCUSDT Results

**Run:** [GitHub Actions 46238309658](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46238309658)  
**Artifact:** [directional-blind-test-2025-46238309658](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46238309658/artifacts/15300514840)  
**Candidate commit:** `486d4c2890ac70c12bad52e091e1d6f6d3af1060`  
**Status:** completed research experiment; no production promotion.

## Protocol

- Instrument: BTCUSDT, Binance USD-M perpetual archive.
- Primary timeframe: 1H; context: 4H and 1D, only candles closed by the 1H cutoff.
- Data integrity: 27 checksum-verified monthly archives per timeframe; 19,752 continuous 1H candles, 4,938 4H candles, 823 daily candles.
- Warm-up: 2023-10-01 to 2023-12-31.
- Training: 2024-01-01 to 2024-12-31.
- Calibration: 2025-01-01 to 2025-03-31.
- Blind holdout: 2025-04-01 to 2025-12-31.
- Frozen model: `directional-softmax-logistic-v0.1`; 19 features; horizons 5/10/20 1H bars; neutral band ±0.5 ATR.
- Training samples: 1,756 / 1,755 / 1,753 by horizon.
- Calibration samples: 431 / 430 / 428.
- Holdout predictions: 330 / 330 / 329.

The holdout feature path used `includeLabels: false`; tests asserted no forward-return labels were calculated before predictions were sealed. Model files, prediction files and source manifest hash were SHA-256 recorded before holdout labels were evaluated.

## Results

| Horizon | Model accuracy | Balanced accuracy | Directional coverage | Directional accuracy when UP/DOWN |
|---|---:|---:|---:|---:|
| 5h | 40.00% | 38.56% | 51.52% | 38.24% |
| 10h | 43.33% | 34.48% | 98.48% | 44.00% |
| 20h | 46.20% | 35.93% | 100.00% | 46.20% |

### Baseline comparison

| Horizon | Model accuracy | Training-majority accuracy | EMA200 baseline accuracy |
|---|---:|---:|---:|
| 5h | 40.00% | 35.15% | 34.85% |
| 10h | 43.33% | 44.24% | 36.97% |
| 20h | 46.20% | 45.29% | 39.21% |

| Horizon | Model balanced accuracy | Training-majority balanced accuracy | EMA200 baseline balanced accuracy |
|---|---:|---:|---:|
| 5h | 38.56% | 33.33% | 35.32% |
| 10h | 34.48% | 33.33% | 32.36% |
| 20h | 35.93% | 33.33% | 35.06% |

Model accuracy confidence intervals from the current five-observation block bootstrap:
- 5h: 35.15%–45.15%
- 10h: 38.48%–49.09%
- 20h: 41.34%–51.67%

All baseline accuracy values lie inside the model's corresponding interval. This does not establish a statistically reliable advantage. The current bootstrap interval is descriptive and is not a paired model-vs-baseline test.

## Main failure modes

1. **Neutral-class collapse at longer horizons.**
   - 10h: only 5 neutral predictions out of 330, while 61 actual outcomes were neutral.
   - 20h: zero neutral predictions, while 48 actual outcomes were neutral.
   - 20h prediction distribution was 155 DOWN / 0 NEUTRAL / 174 UP.
2. **Directional imbalance at 5h.**
   - Only 33 DOWN predictions against 98 actual DOWN outcomes.
   - DOWN recall was 12.24%.
3. **Weak direction quality.**
   - Conditional directional accuracy was 38.24%, 44.00%, and 46.20% at 5/10/20h.
   - The 10h model lost to the majority-class baseline on raw accuracy.
   - The 20h gain over the majority baseline was only 0.91 percentage points.
4. **Regime instability.**
   - Monthly accuracy varied materially. At 5h it ranged from 25.0% (September) to 48.6% (July/December); at 20h it ranged from 33.3% (June) to 55.6% (April).
   - Monthly samples were only 36–38 observations, so these differences are diagnostic, not firm regime conclusions.
5. **Calibration is not a solution to class collapse.**
   - Temperature scaling changed probability sharpness but not the argmax class.
   - It cannot restore a neutral decision when the neutral logit never wins.

## Interpretation

The model shows weak incremental classification value at some horizons, but the result is not robust enough to claim a predictive edge. Balanced accuracy remains close to the 1/3 no-skill level. High directional coverage at 10h/20h is misleading because neutral states are nearly or entirely suppressed.

Two development-only sensitivity experiments were run on this already-opened 2025 period:

### Class-balanced loss sensitivity

Inverse-square-root and inverse-frequency class weights were compared with the original unweighted model (powers 0 / 0.5 / 1.0). Results:
- 5h: effectively unchanged; accuracy 40.0%, balanced accuracy 38.56%, neutral recall 57.76%, DOWN recall 12.24%.
- 10h: unchanged at power 0.5; power 1.0 slightly reduced accuracy from 43.33% to 43.03%. Neutral recall stayed 0%.
- 20h: power 0.5/1.0 moved accuracy from 46.20% to 46.50% and balanced accuracy from 35.93% to 36.19%, but neutral recall remained 0%.

Conclusion: class weighting does not fix neutral-class collapse. Do not promote this change.

### Neutral-band sensitivity

A horizon-scaled band of `0.5 × sqrt(horizon / 5)` ATR was compared with fixed ±0.5, ±0.75 and ±1.0 ATR:
- 5h: the sqrt policy is identical to fixed ±0.5. Wider bands cause near-total NEUTRAL collapse (coverage 6.7% at ±0.75 and 0.3% at ±1.0).
- 10h: sqrt band 0.707 ATR improves balanced accuracy from 34.48% to 39.04% and neutral recall from 0% to 52.48%, but raw accuracy falls from 43.33% to 38.48%.
- 20h: sqrt band 1.0 ATR reduces accuracy from 46.20% to 36.17%; neutral recall reaches only 12.12% and directional coverage remains 87.23%.

Conclusion: no tested band policy improves all horizons. The horizon-scaled rule is a research candidate only, not a promoted label definition.

The current evidence points beyond a simple class-weight or threshold adjustment. The v0.1 19-feature indicator-only model has limited ability to distinguish neutral movement from directional movement, especially at 10/20h. A richer causal model using structural context, breakout/retest lifecycle and impulse/regime evidence should be evaluated as a separate candidate.

The 2025 period is now development data, not an untouched holdout. Any candidate selected using it must be frozen before a separate 2026 blind holdout. No threshold tuned against the already-opened 2025 result may be described as independently validated.

## Boundaries

- BTC only; no cross-asset generalization established.
- Binance archive, not live Bybit feed.
- Close-to-close directional labels only; no intrabar path.
- No fills, fees, funding, spread, slippage, leverage, sizing, liquidation, expectancy or drawdown.
- Not a PnL backtest and not evidence of profitable trading.
- No production LONG/SHORT/WAIT changes.
