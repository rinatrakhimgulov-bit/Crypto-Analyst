# Fixed phase trajectory validation: negative / insufficient coverage
Run 47514730227: all four replay jobs and summary SUCCESS. Source artifacts 15931225187 (BTC Aug),15931090499 (BTC Dec),15929794192 (ETH Dec),15929499824 (ETH Aug), summary 15930333347. 208 eligible LONGs. Independent local native SPOT archive checks: SHA256, continuity, entry, first target touch or 72h timeout, exact outcome identity passed. Rules frozen at 406333c9874dc2eb2223971b248b10ba0ebb0b4d. No post-result threshold changes. Original SWAP hypothesis and reference fill-derived target, actual native SPOT modeled execution. Bank 1000, fixed 50, max20, fee .15%, marked minute NAV.
| Variant | eligible / TP | PnL USDT | marked DD% | .30% fee PnL |
|---|---|---|---|---|
|baseline|208/146|23.770|5.917|9.670|
|phase|36/21|-18.224|3.279|-20.924|
|known phase|36/21|-18.224|3.279|-20.924|
|late >=24h|22/9|-22.435|2.878|-24.085|
|below start|2/2|2.071|.162|1.921|
|late AND below|0/0|0|0|0|
Combined gate has zero coverage, not a successful or failed profitability test. Late-only effect failed. Phase has only four episodes. The previously observed 17/19 first qualifying hits cannot be validated here. 34/36 transition-against candidates at or above observed phase origin; all 22 late candidates at or above origin. Phase label is structural relation, not evidence that price fell after phase start. 
Independent 2000 random selections of equal eligible counts from baseline within symbol/week/route/actual TP band: phase -18.224 versus mean -8.283, empirical 95% range [-17.305,-.044], 23/36 movable, 1.3% draws had lower PnL. Descriptive only, same count not equal exposure, retrospective target band, dependent trades. Fixed late vs known phase matched -22.435 vs mean -19.069, 8/22 movable. 
| episode | eligible / TP | sum net USDT | min/max phase age h | displacement min/max % |
|---|---|---|---|---|
|BTC Dec 11 2025|16/4|-19.788|0/67|0/2.855|
|ETH Dec 12 2025|7/5|-2.657|1/42|-.054/1.431|
|BTC Aug 23 2026|3/3|2.635|0/11|0/1.705|
|BTC Aug 28 2026|10/9|1.586|2/50|-.262/1.375|
First eligible phase candidate in these four episodes: 4/4 TP, +3.928 USDT, marked DD .1614%; post-hoc, tiny sample, not a replacement rule. Other phases raw net per lot: IMPULSE_WITH 15 cases/14 TP/+2.165%; TREND_WITH 42/37/+1.502%; TRANSITION_WITH 77/53/+.142%; RANGE_CONTEXT 24/15/-.247%; TREND_AGAINST 12/6/-.474%; IMPULSE_AGAINST 2/0/-.364%. Do not switch gates based on these results. 
Decision: preserve all negative/null evidence, no production changes. Expand calendar coverage for identical preregistered rules in four additional 28-day periods starting 2025-10-06, 2026-01-05, 2026-06-01, 2026-11-02. These starts chosen to spread calendar coverage without inspecting results for this test; some overlap unrelated prior studies, not pristine holdout. Each has 3d follow-up. No claims of availability until verified native data. Same fixed rule definitions, 2000 within-episode controls, marked NAV. No new optimization or changes to B7/B8. 
