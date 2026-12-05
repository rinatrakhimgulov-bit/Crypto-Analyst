# C5/C6 — late structure versus simple rules
Actual local Python replay, 12 original minute archives SHA256 matched D1, original archived fill, stop (baseline only) and TP verified, all 1321 parent paths reconciled. 598 parents alive at 24h (248 eventual hits, 350 misses). All failures included; no selection on future duration. No B7 changes or deployment.
Rules fixed before replay, exploratory settings, not optimized: C5 after 24h plus finality lag, radius30 C3 break, already-known reference as target and broken local level as protective stop, either direction. C6 wait for closed price adverse >=0.5 of original parent target distance, then closing-price cross back above adverse .25 distance, parent direction and original TP, stop distance min(1% entry, half residual reward). C6 late requires reclaim after 24h. Late direct: parent direction entry after 24h + finality lag, same TP and stop geometry as C6. All new arms require reward >=0.30% price, risk 0.15–1% price, reward/risk >=1.5. Original B7 reference retained original geometry. One candidate per parent, next strictly eligible minute open, check geometry at simulated open (idealized conditional fill); parent boundary enforced; no original SL for new rules. Parent expiry at 72h; parent TP ends local scenario with exit at eligible open unless resting barrier earlier; adverse gaps at open, stop-first same-bar ambiguity. 0.15% entry notional round-trip cost assumption (not actual fee/funding/slippage schedule). Five synthetic assertions passed. No mark-price liquidation or capital model. All realized outcomes resolved.
## All parent-level candidates (overlapping, not executable portfolio)
| Rule | n | TP | SL | TIME | net R | mean net R |
|---|---:|---:|---:|---:|---:|---:|
| B7 reference |1321|511|794|16|-177.72756|-.13454|
| C5 late structure |287|33|253|1|-344.02141|-1.19868|
| C6 fixed |678|197|459|22|-184.03442|-.27144|
| C6 fixed late |347|84|231|32|-88.77784|-.25584|
| Late direct |597|128|418|51|-103.00087|-.17253|
## One position total BTC/ETH (skip occupied, fixed chronological tie-break)
| Rule | n | TP | positive net | gross R | net R | mean net R | closed-trade drawdown R |
|---|---:|---:|---:|---:|---:|---:|---:|
| B7 reference |248|99|40.73%|53.40676|-5.07522|-.02046|34.82151|
| C5 late structure |85|13|15.29%|-25.88432|-86.57497|-1.01853|86.57497|
| C6 fixed |221|64|32.13%|1.11324|-55.55449|-.25138|71.00350|
| C6 fixed late |114|29|35.09%|5.84272|-17.13452|-.15030|23.74547|
| Late direct |144|28|31.25%|19.31340|-8.61482|-.05983|26.71341|
June/Aug/Sep/Oct/Nov/Dec portfolio net R: C5 -27.20/-10.22/-16.78/-.74/-28.31/-3.33; C6 fixed -18.25/-16.03/-23.75/-7.64/+8.75/+1.36; C6 late -6.95/-6.40/-5.39/-.79/+1.75/+.65; direct late -6.61/-3.13/+.51/-7.78/+7.75/+.65; B7 +2.50/+3.31/-10.00/-15.85/+11.54/+3.42. All new arms negative after assumed costs, no evidence of improvement. Closed-trade drawdown is cumulative fixed initial risk units, not intrabar/equity percentage. Previously examined data, no independent holdout; distinct entry counts/exposure and cohort, no significance claim. Late direct has fewer trades and lower closed-trade DD than B7 but weaker mean net return. B7 unchanged. Reject tested configurations, not proof all B8 approaches impossible. Local reproducible script b8_C5_C6_test.py, report b8_C5_C6_report.json and trade CSV delivered in chat; repository records summary only.