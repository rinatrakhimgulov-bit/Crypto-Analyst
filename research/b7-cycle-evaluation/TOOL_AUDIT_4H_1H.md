# Tool-by-tool audit 1: 4H and 1H (2026-12-05)
Source: completed run 47505041715, all eight native OKX replay artifacts (15926885525,15926855789,15926591299,15926557470,15926431774,15926358286,15926278735,15925704820). 625 unique eligible LONG hypotheses, 387 April/July discovery and 238 March/May additional; May ETH contains zero eligible LONG. Frozen SWAP hypotheses executed against native SPOT 1m, original absolute TP, 72h timeout, estimated .15% costs. No modification of analytical engines or trading authority.

## Incremental matched-count control
2000 seeded draws, exact symbol, calendar period/week, entry route and target-distance bands (.5%,1%,2%,4%). Draw the same number per stratum as variant, without replacement from parent variant. Conditional descriptive null, not an executable strategy or significance test, overlapping outcomes. $1000 bank, $50 fixed lot, max20, cash reserved at signal, closed DD.

| Additional windows | Eligible | Eligible TP | Net mean per lot | Portfolio PnL USDT | Matched mean PnL USDT |
|---|---:|---:|---:|---:|---:|
| 4H phase vs baseline | 98 | 67.35% | +0.1232% | -1.2010 | -45.5453 |
| +1H WITH vs phase | 25 | 60.00% | -0.5229% | -6.5361 | +1.6348 |
| +memory vs +1H | 19 | 52.63% | -1.1908% | -11.3129 | -11.2594 |
| prior72Against vs baseline | 95 | 64.21% | +0.0254% | -5.8280 | -34.8581 |

4H selected 82 of 98 from randomizable strata; +1H 21/25; +memory only 1/19, making memory contrast uninformative. Discovery 4H selected 116 (93 TP), net +0.5087%, matched mean -0.0086%; additional selected 98, matched mean -0.9224%. Supports usefulness of phase information on these windows, not proven profitable strategy.

## Separate 4H phases, additional windows
IMPULSE_WITH 4, net -5.520%; RANGE_CONTEXT 12, +1.768%; TRANSITION_AGAINST 98, +0.123%; TRANSITION_WITH 83, -0.401%; TREND_AGAINST 10, +2.167%; TREND_WITH 31, -2.834%. Small samples, no new rule.

## Separate 1H relation inside 4H TRANSITION_AGAINST
Discovery AGAINST 74, TP81.08%, mean net +0.728%; WITH 42, TP78.57%, +0.122%. Additional AGAINST 73, TP69.86%, +0.344%; WITH 25, TP60.00%, -0.523%.
Additional group by route:
| 1H relation / route | n | TP | mean net | median local episode age |
|---|---:|---:|---:|---:|
| AGAINST / EARLY_5M | 33 | 78.79% | +0.482% | 85m |
| WITH / EARLY_5M | 14 | 78.57% | +0.420% | 67.5m |
| AGAINST / CONTROL_15M | 40 | 62.50% | +0.231% | 322.5m |
| WITH / CONTROL_15M | 11 | 36.36% | -1.723% | 225m |

Timing join matched original reaction outcome parentSourceAt to causal cycle snapshot and used original episodeAt. WITH has shorter, not longer, median observed local correction age in both routes and both cohorts. Therefore local timing does NOT support the hypothesis that requiring 1H alignment simply delays entry. Local episode age is not global cycle age; group differences are observational and cannot establish causation. No changes to B2 structure algorithms justified yet.

## Next
Retain 4H phase as promising shadow context, not production gate. Do not require 1H alignment globally. Examine 1H structure, impulse dynamics and 15M event geometry independently on new calendar windows; audit causal structural transition lag against independently defined reference events. Keep memory descriptive; current nested gate too sparse and failed additional data. Do not tune against March/May then call them holdout. Preserve all observation outcomes for eventual journal. No integration into B7/B8 or delivery.
