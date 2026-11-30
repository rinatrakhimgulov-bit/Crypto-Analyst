# B2-D/B2-E dense Bybit replay baseline — 2026-11-30

**Status: NEEDS IMPROVEMENT. This is an automated event-behavior baseline, not an accuracy certificate.**

- Workflow run: [46345943410](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46345943410)
- Artifact: `stage-b-b2de-dense-historical-report`, artifact ID `15344615314`
- Dataset: `mestoness/btc-eth-candles-history`, commit `9ca04178df06ce649f00779a49e11094fe5b1c70`
- Provider sample: Bybit archive only; 2020 through 2025-12-05.
- Method: one rolling 260-candle window per closed candle, stride 1, all BTC/ETH × 1H/4H/1D series.
- B1 admission: synthetic valid wrapper; this is not live B1 replay.

## Coverage and lifecycle counts

| Series | Cutoffs | Unique zones | Late zone appearances | Breakout events | Retest lifecycles | Unmatched breakout events |
|---|---:|---:|---:|---:|---:|---:|
| BTC 1H | 49,698 | 9,057 | 2,869 | 15,036 | 3,338 | 8,566 |
| BTC 4H | 12,230 | 1,190 | 290 | 3,752 | 411 | 2,197 |
| BTC 1D | 1,822 | 60 | 20 | 594 | 26 | 365 |
| ETH 1H | 41,188 | 6,099 | 1,741 | 12,760 | 2,172 | 7,291 |
| ETH 4H | 10,102 | 796 | 170 | 3,094 | 270 | 1,825 |
| ETH 1D | 1,467 | 46 | 8 | 476 | 15 | 287 |

No B2-D/B2-E blocked snapshots occurred in this run.

## B2-D first-touch outcomes

| Series | First touch: held or close inside | First touch: close break | No touch in 20 bars |
|---|---:|---:|---:|
| BTC 1H | 2,572 | 1,768 | 1,847 |
| BTC 4H | 327 | 282 | 291 |
| BTC 1D | 13 | 19 | 8 |
| ETH 1H | 1,743 | 1,265 | 1,349 |
| ETH 4H | 214 | 211 | 200 |
| ETH 1D | 12 | 13 | 13 |

“Held or close inside” is deliberately not called a successful support/resistance reaction. It includes closes inside the zone and is only the first range-intersection episode. These counts do not measure zone accuracy.

## B2-E raw breakout-direction outcomes

Directional close returns are measured from the breakout candle close at 5/10/20 bars. They are descriptive and exclude execution costs.

| Series | Horizon | Positive rate | Median direction-adjusted return |
|---|---:|---:|---:|
| BTC 1H | 5 bars | 45.17% | -0.0870% |
| BTC 1H | 10 bars | 46.32% | -0.0968% |
| BTC 1H | 20 bars | 47.20% | -0.1079% |
| BTC 4H | 5 bars | 45.66% | -0.1807% |
| BTC 4H | 10 bars | 46.67% | -0.1951% |
| BTC 4H | 20 bars | 47.77% | -0.2334% |
| BTC 1D | 5 bars | 48.57% | -0.3135% |
| BTC 1D | 10 bars | 46.54% | -0.6512% |
| BTC 1D | 20 bars | 48.57% | -0.4907% |
| ETH 1H | 5 bars | 46.21% | -0.0957% |
| ETH 1H | 10 bars | 47.22% | -0.0906% |
| ETH 1H | 20 bars | 48.24% | -0.0874% |
| ETH 4H | 5 bars | 47.27% | -0.2093% |
| ETH 4H | 10 bars | 47.53% | -0.1497% |
| ETH 4H | 20 bars | 49.77% | -0.0225% |
| ETH 1D | 5 bars | 49.05% | -0.1137% |
| ETH 1D | 10 bars | 49.68% | -0.0619% |
| ETH 1D | 20 bars | 46.72% | -1.4886% |

**Interpretation:** raw breakout direction alone does not show a convincing positive forward distribution in this sample. Positive rates are below or near 50%, and median direction-adjusted returns are negative at every series/horizon. This is not a direct test of the retest confirmation label, which requires separate post-confirmation outcome scoring. It is enough to reject any claim that a B2-C/B2-E breakout direction is already a useful standalone directional signal.

## Defect signal: late zone appearance

The replay found 5,098 first appearances of a zone whose declared `available_at_ms` was earlier than the cutoff at which that exact zone membership first appeared in the rolling replay. The share varies by series and is substantial on several timeframes.

This is not a false-positive count. It is a visibility/provenance mismatch signal. B2-D clusters are re-evaluated as new pivots arrive; the same set of old pivots can become a separate cluster only after a new pivot changes the price-sorted segmentation. The current implementation sets `available_at_ms` to the latest constituent pivot availability, which can backdate the cluster's actual first visibility.

**Required fix:** add a distinct cluster-membership first-visible timestamp, preserve evidence availability separately, and make B2-G render the zone only from first visibility. Add a regression test where a later lower pivot splits an earlier cluster and creates a new upper subcluster from old pivots.

## Decision

- B2-D: NEEDS IMPROVEMENT — first-visible timing must be fixed and re-tested.
- B2-E: NEEDS IMPROVEMENT — no positive directional value established; score outcomes after successful/failed retest confirmation before deciding whether the lifecycle adds value.
- No APPROVED status. No production decision path or trade authority changes.
