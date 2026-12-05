# Supplemental matched-count minute-risk control (2026-12-05)

Eight original native SPOT archives from run 47505041715, 625 eligible LONGs. No new windows used. 2000 seeded draws per contrast/cohort, 8000 draws total. Match number of eligible hypotheses by instrument, period, week, entry route and actual relative TP distance band (.5%,1%,2%,4%). Draw without replacement within strata, from baseline for phase, from phase for phase+efficiency. Actual TP geometry is retrospective; not a deployable random entry strategy. Use frozen $1000 / $50 / max20 / .15% estimated fee / 72h timeout simulator, and mark positions by previous minute close. Compare accelerated NumPy calculation with prior minute audit for each observed selection (exact within floating point tolerance). All checks passed in local analysis.

| Cohort / variant | Eligible / randomizable | Observed PnL USDT | Control mean PnL [2.5%,97.5%] | Observed marked DD | Control mean DD | Observed PnL above draws | Observed DD below draws |
|---|---|---|---|---|---|---|---|
| Apr/Jul phase |116/98|29.0311|-.5379 [-11.1888,10.2573]|2.1735%|3.0978%|100%|99.25%|
| Mar/May phase |98/82|-1.2010|-45.5453 [-64.2012,-26.8880]|5.2080%|7.1550%|100%|99.75%|
| Apr/Jul phase_eff |40/27|19.5940|18.4284 [15.6239,21.4085]|.4637%|.4810%|78.35%|54%|
| Mar/May phase_eff |30/25|11.0403|6.1534 [-2.2931,14.4334]|2.0538%|1.9836%|86.2%|32.7%|

Phase shows a stronger descriptive effect than incremental efficiency. Observed exposure duration also varies: phase 194674/221150 position-minutes vs controls 235439/250286; phase_eff 76587/69984 vs controls 66333/73128. Equal candidate count is NOT identical exposure, simultaneous positions, accepted count or time in market. Phase selection has 115/92 accepted vs control averages 115.89/97.71. Results cannot establish a causal or statistically significant advantage, especially after retrospective feature selection and overlapping trades. Do not select or tune a rule from these data. Await fixed comparison run 47511076107; as of last check all four frozen hypothesis steps completed and SPOT download in progress. Original B7/B8 and live app unchanged.

Reproduce with NumPy installed: python matched_mtm.py --archives DIR --exploration FEATURE_CASES_JSON --output REPORT_JSON. Omit --exploration for completed preregistered context artifacts. The CLI adaptation does not change calculation; test with new artifacts after their availability.
