# R3 Directional Assessment: Historical Replay Results

**PR:** [#70](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/70)  
**Run:** [GitHub Actions 46239553584](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46239553584)  
**Artifact:** [r3-directional-assessment-historical-replay](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46239553584/artifacts/15300839859)  
**Exact head:** `562db9caf57b4b515d13ada75f8a33ccf5a33938`  
**Engine:** `1.0.1-directional-assessment`

## Method and limitations

- BTCUSDT and ETHUSDT; 1H, 4H and 1D.
- 7,440 sampled snapshots across six series.
- Rolling 260-closed-candle prefix; future close returns measured at 5/10/20 bars.
- Historical source: pinned Bybit USDT-M archive recorded in the repository.
- The archive overlaps earlier PR #60/#62 research windows. This is not an independent holdout.
- B1 is reconstructed as a contract-shaped archive adapter; it is not live provider validation.
- Adjacent snapshots overlap heavily and are not independent.
- Outcomes are close-return observations, not executable fills or PnL.

## Results

R3 issued 452 directional calls out of 7,440 snapshots:
- UP: 143
- DOWN: 309
- NO_CLEAR_EDGE: 6,988
- Directional coverage: 6.08%

| Horizon | R3 median directional return | R3 positive rate | Full regime-only positive rate |
|---|---:|---:|---:|
| 5 bars | -0.14651 ATR | 43.81% | 47.14% |
| 10 bars | -0.31573 ATR | 43.02% | 48.86% |
| 20 bars | -0.06582 ATR | 48.66% | 50.78% |

On the 428 timestamps where both R3 and the Market Regime engine issued a direction:
- R3 and regime direction agreed 100% of the time.
- The matched R3 outcomes are exactly the matched regime-only outcomes.
- Positive rates on the matched subset were 43.22%, 43.33%, and 48.58% at 5/10/20 bars.

Only 24 R3 calls occurred while the regime was neutral. Their positive rates were 54.17%, 37.50%, and 50.00% at 5/10/20 bars, too few observations to establish anything.

## Main weakness

The current R3 rule requires at least two domains to support a direction **and no domain to oppose it**. In practice this makes every directional call agree with the regime direction. R3 therefore acts as a restrictive confirmation filter on Market Regime, not as an independent directional engine.

The filter reduced call coverage to 6.08%, yet the directional outcomes were worse than the full regime-only baseline at all three horizons. On matched timestamps it added no directional information at all.

## Next candidate to test

A separate research policy should test true 2-of-3 majority consensus:
- issue UP when at least two domains support UP and UP support exceeds DOWN support;
- issue DOWN when at least two domains support DOWN and DOWN support exceeds UP support;
- allow two agreeing domains to outweigh one opposing domain;
- retain NO_CLEAR_EDGE for ties, unavailable evidence or invalid inputs.

This is a candidate hypothesis, not an approved change. It must be evaluated on development data, frozen, then tested on a fresh 2026 holdout. Do not tune against this overlapping archive and call it independent validation.

## Production boundary

R3 remains `READ_ONLY_NO_SIGNAL`, has no calibrated probability, and does not change BasicAnalyticsEngine or production LONG/SHORT/WAIT. No merge or deployment is authorized by this report.
