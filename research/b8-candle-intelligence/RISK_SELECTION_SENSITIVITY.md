# Wide-stop selection sensitivity (retrospective)
Executed local Python against existing 7926-row wide-stop ledger. Verified 1321 unique parent keys, six RR rows per parent, identical entry and TP, original netR = grossR - 0.15/riskPct. Restricted to 1297 parents with complete 72h horizon (exclude 24 early December hits). Fee-inclusive initial monetary risk normalization netR/(1+0.15/riskPct). Not a new historical replay; not independent evidence. No parameter tuning, no B7 changes, no B8 development.
| Risk:reward | All net R | One global position net R | One per symbol net R | Global excluding Nov/Dec | Same 46 entries, fixed 72h lockout |
|---|---:|---:|---:|---:|---:|
|1:2|-105.269|-7.017|-6.535|-15.777|-3.466|
|1:1.5|-144.831|-10.417|-9.757|-17.983|-8.686|
|1:1|-93.911|8.065|2.815|1.402|-3.389|
|1:.75|-77.649|10.434|4.907|2.851|-4.602|
|1:.5|-54.882|7.847|3.473|3.982|-3.672|
|1:.25|-14.947|2.899|2.421|.642|-4.017|
For 1:.75 global n140, net BTC +12.442R, ETH -2.008R; reverse ticker priority on timestamp ties n142 +12.522R. For 1:2 reverse tie n235 +8.054R versus original priority -7.017R, illustrates sensitivity of competing entry selection. At 1:.5 global n122 BTC +8.515R, ETH -.668R. Per-symbol selection has up to two concurrent positions, not equal maximum aggregate capital risk. Fixed 72h lockout identical chronological cohort across RR (46 entries) not proposed strategy; no future information in entry selection, reduced power. All ratios negative on that cohort. Different exit times influence future accepted entries in dynamic lockout. Cannot attribute positive results solely to stop geometry; must test portfolio selection and instrument effects on unseen dates. April/July calendar holdout already launched on commit 3586db39c0a3951aec9deb2c805fbe7f4f4c2a4e, run 47491225200, no modification to preregistered rules.
Source script and JSON audit report delivered in conversation. Costs hypothetical 0.15% notional, no liquidation, mark price, intratrade equity drawdown or statistical significance claim.