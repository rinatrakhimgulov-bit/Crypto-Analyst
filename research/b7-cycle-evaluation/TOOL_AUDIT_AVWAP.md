# Tool audit 5: completed stateless Anchored VWAP
Run 47509977104: all eight replay jobs and summary success. Archived artifact IDs 15929040223,15928705620,15928695625,15928681300,15928675688,15928551525,15928506031,15928356591; summary 15928009165. 16,128 valid frame observations (5376 per frame); verified 60,044 anchor calculations, including repeated observations of same anchor, not unique independent events. Independent native quote/base checks passed, no blocked or excluded anchors reported. Major high/low, structural break, volume spike reasons may share an anchor. Static display module only, not stateful session.
4H raw net returns per hypothesis, below / above anchored average, after .15% costs:
- Major low: Apr/Jul +.62886% / -.06746%, Mar/May +.30778% / -.93452%.
- Major high: +.50420% / -.10284%, +.32208% / -1.59540%.
- Structural break: +.36468% / +.01066%, -.16611% / -.68990%.
- Volume spike: +.33839% / -.02471%, -.37633% / -.35941%.
Rejoined 625 unique cases with archived zone run 47508728910, verified equal outcomes, entry, TP and cycle.
## Incremental matched descriptive comparison
Below minus above net return percentage points, exact strata symbol, period, week, route, phase, actual relative TP distance band (.5%,1%,2%,4%). Weighted by min group size; additional adjustment 1H relation, 4H efficiency > discovery threshold .7700868487636904 and 4H opposing zone geometry. These are observational and partly retrospective conditioning, not independent samples or an executable strategy.
| Anchor | Base matched Apr/Jul, Mar/May (equivalent n per arm) | Additional adjustment Apr/Jul, Mar/May (n) |
|---|---|---|
|Major high|+.705,+.594 (48,20)|+.796,+.772 (8,6)|
|Major low|+.630,+.146 (48,28)|+.927,+.048 (9,3)|
|Structural break|+.233,-.088 (70,37)|+.024,-.109 (16,9)|
|Volume spike|+.308,-.769 (67,34)|+.635,-2.896 (16,11)|
Inside TRANSITION_AGAINST, major low below/above discovery 82/+ .7972%,34/-.1869%; additional 73/+.0450%,25/+.3516%. Full matched count 5 and 1 equivalent per arm respectively. No robust independent effect in existing phase; do not combine highly correlated indicators into mandatory confirmations. Retain descriptive AVWAP. Need additional preregistered windows; these four windows are exploratory, not untouched validation. No changes to either frozen core or delivery.
