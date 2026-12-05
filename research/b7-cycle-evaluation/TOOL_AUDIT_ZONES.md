# Tool audit 4: zone geometry and observed lifecycle
Completed run 47508728910: all 8 replays and summary SUCCESS. Unit run 47509001070 SUCCESS. 5376 hourly upper snapshots, 64512 lower snapshots, 625 original eligible LONGs. Exact reference reaction-report comparison and byte-identical minute SWAP series passed for all shards. SPOT outcomes unchanged. Source artifact IDs: 15928245918,15928022643,15927908130,15927724268,15927619468,15927423847,15927324452,15927139971. Summary artifact 15927714325.
## Candidate-time geometry
Use closed SWAP 5m price and provisional 2R target, not future fill. Native SPOT execution outcomes, fixed original absolute TP and 72h timeout, estimated .15% costs. Original role resistance intersecting [signal price, provisional TP]. Compare inside same symbol, period, week, route, parent phase, actual relative TP distance band (retrospective). Matched difference is obstacle minus clear, percentage points per lot, not causal effect or strategy.
| TF | Apr/Jul obstacle / clear net | Mar/May obstacle / clear net | matched difference Apr/Jul, Mar/May | common stratum equivalent per arm |
|---|---|---|---|---|
|1D|+.5884% / +.0915%|-.7505% / -.3626%|+.6848, -1.8408|38,3|
|4H|+.4759% / +.0326%|+.3611% / -1.3138%|+.6068, +1.4406|38,35|
|1H|+.2783% / -.0551%|+.0113% / -1.3876%|+.9102, -.1117|48,35|
|15M|+.2525% / -.2885%|-.3591% / -.4305%|+.8840, -.4518|34,22|
|5M|+.2014% / -.0675%|-.1927% / -2.2109%|+.6792, +.9762|21,11|
Contrary to a simple obstacle veto, presence of original resistance on the path is associated with better results on 4H across these cohorts, 5M much less common support in matching. Not a causal claim; all data already explored. Geometry alone cannot determine zone strength.
## Observed lifecycle
Independent local replay of recorded zone snapshots using native minute archives, 5m closed bar observations, exact geometry identity, no pre-observation events; same 625 cases matched to original features and all original obstacle counts reproduced. Test observed break, separation, retest beyond original resistance, reclaim. Reset continuity on disappearance or geometry change; no inferred historical age. Upper touch count unavailable. The comparison below is candidate-time presence of at least one continuously observed broken/retested former resistance entirely below price. It is not proof of actual support.
| TF | Apr/Jul present n/net, absent n/net | Mar/May present n/net, absent n/net | matched present minus absent pp |
|---|---|---|---|
|4H|254/-.0307%,133/+.5901%|152/-.7024%,86/+.2153%|-.4116,-1.0573 (18,10 equivalent per arm)|
|1H|297/+.0360%,90/+.6665%|120/-.8709%,118/+.1378%|-.2734,+.4307 (36,22)|
|15M|221/-.0940%,166/+.5509%|107/-.1767%,131/-.5293%|-.5359,-.6517 (68,24)|
|5M|133/+.1267%,254/+.2119%|85/-.7025%,153/-.1865%|-.0071,-.5138 (64,45)|
Day no present observations in additional cohort. Most nearest opposite zones are original-side observed, so cannot meaningfully distinguish unresolved/broken states with sparse samples. Important: post-break retest does not guarantee continuation, may indicate a mature leg; no evidence here of causal explanation. Local analysis independently reproduces the research lifecycle rule, not a production module integration. No age/touch threshold selected, no accuracy/recall claim. 
## Decision
Retain B2D and zone memory unchanged. Do not prohibit trades due to resistance or require retest as confirmation. 4H zone location worth independent prospective validation alongside phase context. Explore position within cycle and interactions with actual directional dynamics, not additive votes. 1H/15M inconsistent. Need richer histories and independent reference labeling for correctness. Next separate tools: volume and Anchored VWAP; no changes to large core, B7, B8 or delivery.
