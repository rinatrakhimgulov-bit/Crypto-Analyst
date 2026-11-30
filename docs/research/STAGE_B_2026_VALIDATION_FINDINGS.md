# Stage B 2026 validation: disposition

Exact tested head: 893c121498d4cb5b31aaa8212585a1b5caf245.
Run: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46435572292 (SUCCESS).
Sealed predictions artifact: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46435572292/artifacts/15386314041.
Full result artifact: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46435572292/artifacts/15386363860.
Prediction SHA-256: e849a6d0701ef3dc75894d72efe1655e1f7f15e1bc42234a6032ee2c8b41f159.

Period January through October 2026 UTC, BTC/ETH Binance USD-M futures, six series, 20,408 rows including warmup, 84 verified monthly archives, 1,442 direction observations with non-overlapping 12-bar forward windows within each series, 368 matched Squeeze pairs. Assets/timeframes remain dependent; non-overlap is not statistical independence. Other project studies have previously used 2026 data. B1 quality synthetic; this is temporal/cross-venue evaluation of fixed rules, not untouched global blind holdout.

## Disposition of fixed directional context filter
Six-bar outcome, hypothetical next-open to sixth-close direction-adjusted mean return after 16 bps fixed round-trip cost. Values in bps.
|Series|Baseline n|Baseline net|Accepted n|Accepted net|Rejected net|SMA20 on accepted net|
|---|---:|---:|---:|---:|---:|---:|
|BTC 1H|560|-14.90|218|-13.33|-15.89|-18.7|
|ETH 1H|560|-11.70|231|4.14|-22.83|3.0|
|BTC 4H|139|-21.50|58|-31.41|-14.41|-32.0|
|ETH 4H|139|-60.94|59|-55.40|-65.02|-65.5|
|BTC 1D|22|32.79|11|0.36|65.23|0.4|
|ETH 1D|22|120.15|8|33.85|169.47|33.8|

Accepted count 585/1442 (40.57%). ETH 1H accepted six-bar net +4.14 bps, with +4.5 and +3.8 bps in Jan-May and Jun-Oct respectively; the same subset SMA20 net +3.0 bps and hit rate B2-C 114/231, SMA20 109/231. A small isolated result, not enough to deploy. BTC 4H accepted -62.4 then +4.2 bps across halves; ETH 4H -91.9 then -20.1. Daily groups too small. Baseline/accepted/rejected results are not a full strategy simulation; no funding or slippage. No robust directional advantage; do not make VWAP+volume a mandatory entry filter. POC alignment modestly improves 1H descriptive means but remains negative after cost; 4H mixed/adverse. Relative-strength sign alignment not a reliable directional filter. Do not condemn the descriptive modules because a single combination failed.

## Squeeze
Six-bar mean future true range >= 1.25x trailing ATR:
|Series|Matched pairs|Release hit|Control hit|
|---|---:|---:|---:|
|BTC 1H|153|59|32|
|ETH 1H|148|47|30|
|BTC 4H|32|14|6|
|ETH 4H|31|11|3|
|BTC 1D|2|1|0|
|ETH 1D|2|0|0|
Replicates descriptive 1H/4H volatility association on another venue and later period. Keep research context only; no direction or profit claim. Daily sample inconclusive. Aggregate only descriptive, not independent.

## Next experiment
Do not retune on 2026 outcomes. Separate structural-event timing from persistent structure state: test B2-C break and single-level retest resolution as event-anchored candidates; compare against same-direction time/regime/volatility-matched controls. Freeze level and buffer at break; decision only after confirmation, next-open outcome. Use pre-2026 archive for development, keep a separate future/unseen period for later validation. Compare failed and successful retests without conditioning on future outcomes. Evaluate incremental benefit over price-only controls; do not assign automatic weights based on this study. Keep current production and main untouched. No claim that complete MTF/B7/Shadow or UI integration was tested.
