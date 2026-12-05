# Tool-by-tool audit 2: movement dynamics and maturity
Source: all 8 archived shards of run 47505041715. Same 625 unique eligible LONGs, 387 discovery April/July and 238 additional March/May. Original SWAP hypothesis to native SPOT 1m, TP and 72h timeout unchanged, .15% estimated round-trip costs. All 10 features present; parent snapshot and confirmed candle precede candidate. March/May already inspected, not pristine validation for this new exploratory feature search.
## Semantics
Read pinned large-core-dynamics-r1/dynamics.mjs at 2bf057d97cbb937598f0723880cb4aac7802fa0e. Age is bars from forming path anchor (last known pivot), not age of entire impulse or phase. NetRelative is signed displacement normalized by pre-anchor median true range, not a directional strength score. Efficiency = absolute net displacement / sum of absolute close-to-close travel (not probability of trend continuation). VelocityChange = late signed normalized velocity minus early signed normalized velocity, not magnitude of acceleration: positive may signify deceleration of falling price. ProtectedDistanceAtr is distance to structural protected level, not distance to TP. Never reinterpret these as directly actionable forecasts.
## 10 separate feature contrasts
Fit lower and upper tertile boundaries to April/July feature distribution only, leave ties together; calculate all periods separately. No feature threshold tuned on March/May. Mean net (% per lot):
| Feature | Discovery low/mid/high | Additional low/mid/high |
|---|---|---|
| 4H path age | .122/.147/.343 | -.250/.161/-.931 |
| 4H signed amplitude | .345/.160/.041 | -.828/-.039/-.156 |
| 4H efficiency | .016/.077/.455 | .009/-.848/-.154 |
| 4H velocity change | .140/.510/-.100 | -.280/-.183/-.958 |
| 4H protected distance | -.168/.344/.372 | .435/-.434/-1.205 |
| 1H path age | -.060/.365/.525 | -.437/-.042/-.670 |
| 1H signed amplitude | .399/.060/.089 | -.064/-.441/-.552 |
| 1H efficiency | .254/.275/.017 | .038/-1.149/-.177 |
| 1H velocity change | .097/.223/.228 | .090/-.914/-.443 |
| 1H protected distance | .016/.069/.464 | -.583/-.093/-.474 |
No standalone maturity or acceleration rule warranted.
## Conditional efficiency, 4H TRANSITION_AGAINST
Fixed discovery high threshold: 4H > .7700868487636904; 1H > .7872229659378305. High vs all other valid values.
| Frame | Cohort | High n / mean net | Other n / mean net | Matched difference |
|---|---|---|---|---|
| 4H | Apr/Jul | 40 / +.9797% | 76 / +.2608% | +.3117 pp, 13 per arm equivalent |
| 4H | Mar/May | 30 / +.7360% | 68 / -.1472% | +.3044 pp, 19 per arm equivalent |
| 1H | Apr/Jul | 40 / +.3827% | 76 / +.5751% | +.1847 pp, 15 per arm equivalent |
| 1H | Mar/May | 34 / -.3317% | 64 / +.3648% | -.2881 pp, 19 per arm equivalent |
Matched differences: within exact symbol, period, week, route, target-distance band (.5%,1%,2%,4%), 1H relation, take group mean high minus other and weight by min(group sizes). Common-stratum equivalent counts, not independent matched pairs. No significance inference. In additional cohort high 4H efficiency TP 66.67%, other 67.65%; larger median TP distance 2.032% vs 1.824%. Positive net difference is not higher hit rate. All 7 nonempty symbol-period high-4H subgroups positive in this conditioned sample, some very small (3 cases), not proof of robustness. 
## Decision
Keep existing dynamics engine; do not convert metrics into unconditional gates. Prioritize conditional 4H efficiency for preregistered additional windows. Do not treat 1H high efficiency, velocity or anchor age as evidence of impulse maturity. Test true phase age and anchor-based maturity separately with full hourly context, and use signed displacement plus signed velocity to distinguish acceleration/deceleration. Need independent calendar data, matched controls and a portfolio test before any integration. Next tool audit: BOS/CHoCH event semantics and delay, then zones and remaining tools. Frozen large core, B7, B8 and app unchanged.