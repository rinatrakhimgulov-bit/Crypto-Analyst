# Supplemental portfolio risk audit (2026-12-05)
Recomputed 625 exploratory LONG cases against original eight native SPOT minute archives, run 47505041715. Exact archive hashes, continuity, case identity, entry open, first target touch or 72h exit and return checks passed. Join to previously calculated feature matrix. Five local synthetic tests passed (floating loss, cost timing, reserved cash, cash limit, empty). All seven variants unchanged; this is NOT the result of the pending preregistered run 47511076107. Account 1000 USDT, 50 fixed per lot, 20 simultaneous reserved/active lots, 0.15% estimated roundtrip charge; mark open lots at entry then prior minute close, full estimated cost at entry for marking only. Exit at original modeled minute boundary. Maximum drawdown is from peak NAV, not initial balance; not intraminute worst-case or actual execution costs.
| Variant | Apr/Jul accepted, PnL USDT, marked DD% | Mar/May accepted, PnL USDT, marked DD% | Mar/May one per symbol PnL |
|---|---|---|---|
|baseline|353,+35.531,6.523|212,-49.918,11.157|-11.497|
|phase|115,+29.031,2.174|92,-1.201,5.208|-4.167|
|phase_eff|40,+19.594,.464|30,+11.040,2.054|-.604|
|phase_zone|50,+8.301,1.269|75,+20.165,4.072|-5.610|
|phase_avwap_high|100,+30.050,1.594|88,-3.350,5.212|-3.893|
|phase_avwap_low|82,+32.684,1.362|73,+1.642,4.530|-1.955|
|phase_eff_zone_avwap|11,+6.435,.352|24,+11.386,1.403|-2.219|
Risk reductions partly reflect fewer simultaneous positions. One-position-per-symbol sensitivity shows positive exploratory PnL is not robust to allocation restrictions. No profitability claim or live position-sizing change. Use mtm.py --archives directory-of-completed-context-zip-artifacts --output context-mtm.json for new run after all four shards complete. Do not mix exploratory and new cohorts. The existing preregistered workflow is unchanged. 
