# Directional Probability Engine and 2024 Blind Historical Test

**Status:** research specification; no engine or historical result is claimed by this document.
**Branch:** `research/directional-blind-test-2024-11-29`
**Base:** PR #62 candidate head `720656741fa9fd5f62e1b4e401f70ea353fc48ea`
**Production impact:** none. No HTML, UI, production LONG/SHORT/WAIT, or thresholds are changed.

## 1. Research question

Can a causal, explainable model estimate the likely direction of BTCUSDT movement from information available at a historical candle close, including 1H price/volume features and only fully closed 4H/1D context?

This is a directional forecasting experiment, not a trade backtest and not a profitability claim.

The experiment deliberately separates:

1. **Directional estimate:** probability of DOWN / NEUTRAL / UP over a fixed future horizon.
2. **Entry readiness:** whether a specific setup has a valid entry, invalidation, and sufficient structural room. This remains a separate downstream question and is not required for a directional forecast.

A forecast may therefore be UP while entry readiness is WAIT. That is not a contradiction.

## 2. Dataset and time split

Instrument: Binance USD-M BTCUSDT perpetual archive, used as a historical data source. It is not represented as Bybit data or as a live-feed replay.

Timeframes:
- 1H: forecast decision clock.
- 4H: higher-timeframe context.
- 1D: higher-timeframe context.

Archive coverage:
- Warm-up only: 2023-10-01 through 2023-12-31.
- Development/training: 2024-01-01 through 2024-04-30.
- Calibration/validation: 2024-05-01 through 2024-06-30.
- Blind holdout: 2024-07-01 through 2024-12-31.

The first half of 2024 is visible during development. The second half is held out from model fitting, feature selection, threshold changes, and policy decisions. The warm-up period supplies indicator history only and must not contribute labelled training examples.

Before holdout evaluation, freeze and record:
- exact source archive URLs and SHA-256 checksums;
- code commit and model/feature version;
- feature list and missing-data rules;
- label thresholds and horizons;
- model hyperparameters and calibration method;
- sampling cadence and baseline definitions.

No parameter or feature changes are allowed after inspecting holdout results. Any later revision requires a new untouched holdout period.

## 3. Causal timing and no-look-ahead rules

At each 1H decision timestamp:
- The current 1H candle must be fully closed.
- A 4H or 1D candle may be used only when its close timestamp is at or before the 1H decision timestamp.
- Forming candles are excluded from all features.
- Indicator values are computed only from candles available at that cutoff.
- The model is fitted only on labelled examples whose full future label horizon ends inside the training period.
- Calibration examples are drawn only from May–June 2024 and are not used to fit feature weights.
- Holdout labels are opened only after all holdout predictions and model artefacts have been written and hashed.

The replay must be prefix-invariant: calculating a prediction from a prefix must produce the same result as calculating that same timestamp from a longer file, provided the longer file is truncated at the same cutoff before feature generation.

## 4. Labels and forecast horizons

Primary forecast clock: 1H.

Pre-registered horizons: 5, 10, and 20 closed 1H candles.

For each horizon, calculate the future close return from the decision close and normalize by ATR(14) known at the decision time. Apply a pre-registered neutral band so small moves are not forced into UP or DOWN. The initial candidate threshold is ±0.5 ATR; it must be frozen before holdout and sensitivity-tested only on the training/calibration period.

Labels:
- UP: normalized forward return is above the positive threshold.
- DOWN: normalized forward return is below the negative threshold.
- NEUTRAL: return lies inside the band.

Future candles are used only to assign retrospective labels, never to construct a forecast.

Sampling cadence must prevent the 20-bar primary outcome windows from overlapping. If denser predictions are later reported, overlapping outcomes must be explicitly treated as dependent observations and must not be presented as independent sample size.

## 5. Model and features

The first candidate is a small, deterministic, interpretable three-class model. It must not depend on opaque external AI calls.

Candidate features, all computed causally:
- 1H close relative to EMA20 / EMA50 / EMA200, normalized by ATR.
- 1H EMA slopes over fixed prior windows, normalized by ATR.
- 1H returns/momentum over fixed prior windows, normalized by ATR or price.
- ATR(14) relative to price.
- Candle body, range, and close location, normalized by ATR.
- Current closed-candle volume relative to a prior rolling baseline.
- 4H close/EMA and EMA slope context.
- 1D close/EMA and EMA slope context.

Feature list, windows, scaling, missing-value handling, and model hyperparameters must be fixed before the blind period. No feature may use a pivot or pattern before its causal confirmation/availability time.

The first report must also include simple baselines:
- majority-class predictor fitted on training labels;
- a simple EMA trend-direction baseline;
- optionally a momentum-only baseline.

The complex model is useful only if it beats reasonable baselines on the blind period.

## 6. Probability calibration

Raw model scores are not automatically trustworthy probabilities.

Fit model parameters on January–April. Use May–June only for probability calibration and pre-holdout diagnostics. Freeze both model and calibrator before July.

Report:
- multiclass Brier score;
- log loss;
- reliability by confidence bucket;
- calibration sample count;
- class prevalence in train, calibration, and holdout.

Do not describe a score as a calibrated probability unless calibration is performed and independently checked. If calibration is unstable or sample size is insufficient, report directional scores/classes without probability language.

## 7. Required holdout report

For each horizon (5 / 10 / 20 bars), report:
- number of evaluated forecasts and class distribution;
- confusion matrix;
- overall accuracy and balanced accuracy;
- precision, recall and F1 for DOWN / NEUTRAL / UP;
- directional accuracy conditional on non-neutral forecasts;
- directional coverage (share of forecasts not NEUTRAL);
- multiclass Brier score and log loss, if calibrated probabilities are emitted;
- baseline comparison;
- results split by month and by predicted class;
- false high-confidence forecasts;
- missed large moves and late direction changes;
- missing/invalid data exclusions.

Include confidence intervals. Because market observations are time-dependent, use time-block bootstrap or another dependence-aware interval method; do not use naive independent-observation intervals.

## 8. Separate entry evaluation

This experiment does not count a correct directional forecast as a winning trade.

Entry readiness remains a distinct layer. A future trade study must define entry timing, executable price assumptions, invalidation, target, fees, spread, slippage, funding, leverage, sizing, and liquidation risk. It must report expectancy, drawdown, and exposure, not just directional accuracy.

The existing Entry Readiness Engine and Shadow Decision research remain read-only and are not weakened to improve directional forecast frequency.

## 9. Acceptance gates

1. Archive integrity: checksums verified; timestamps aligned; no duplicate, missing, or malformed rows in the selected evaluation window.
2. Causal integrity: no forming candles, no future HTF candles, no look-ahead in indicators or labels.
3. Prefix invariance and deterministic replay tests pass.
4. Training/calibration/holdout separation is enforced by code, not just by convention.
5. The holdout prediction file is persisted and hashed before holdout labels are joined.
6. Baselines and dependence-aware uncertainty are reported.
7. No production integration until the owner reviews the blind report and approves a separate implementation proposal.

## 10. Current status

- Research branch created from the current PR #62 candidate head.
- This specification is the initial protocol only.
- Historical data has not yet been downloaded or validated in this stage.
- No forecasts, accuracy, calibration, predictive edge, or profitability result is claimed.
- No changes to `main`, production HTML, PR merge state, or deployment.
