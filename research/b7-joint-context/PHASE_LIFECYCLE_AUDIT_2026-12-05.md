# Phase 4H lifecycle audit, 2026-12-05
Sources: 12 symbol/window shards, 8 original cycle artifacts from 47505041715 and 4 fixed joint-context artifacts from 47511076107. Full hourly phase chronology from matching 47509977104 AVWAP artifacts for original windows and joint-context captures for Feb/Sep. 8064 contiguous hourly observations; 849 eligible original LONG hypotheses with original native SPOT outcomes. SWAP minute archives checked against SHA256 manifest, hourly close taken from prior closed minute, exact spot case identity and target/entry/outcome checks. Reconstructed phase ages and left censor flags match the frozen interpreter for all 849 cases. No future information in candidate features; only descriptive completed episode length uses later observations.
## Phase meaning and coverage
A phase episode is uninterrupted identical phase with unchanged daily direction, observed hourly. First snapshot or daily-direction change is left-censored by the existing interpreter policy; exclude from age/trajectory analysis, not from general phase statistics. Do not equate observed phase age with true correction age. 305 TRANSITION_AGAINST LONGs, 35 distinct episodes, 294 known-age hypotheses across 34 episodes. 33 fully observed episodes, median duration 40h. All 11 censored cases come from one episode and hit TP (mean +2.7489% net); this affects original additional cohort. 
| Age | n | episodes | TP hit | mean net per lot after .15% costs |
|---|---:|---:|---:|---:|
|0-<12h|68|32|73.529%|+.666884%|
|12-<24h|67|26|61.194%|-.143813%|
|24-<48h|90|24|77.778%|+.483773%|
|48h+|69|9|84.058%|+.342509%|
Raw age relation not monotonic. 48h+ reflects only 9 episodes. First candidate per episode: 23/35 hit, net +.53459%; per cohort Apr/Jul 10/14 +.7751%, Mar/May 2/9 -1.4943%, Feb/Sep 11/12 +1.7757%. Equal episode weighted means +.94013% across all 35; 30 positive episodes. Not independent inference or a portfolio. 
## Previous observed phase (known age only)
TRANSITION_WITH 135 cases /17 episodes /76.296% TP /+.474722% net; TREND_WITH 85/8/63.529%/-.028232%; RANGE_CONTEXT 56/6/87.5%/+.537160%; IMPULSE_AGAINST 13/2/76.923%/+.510266%; TREND_AGAINST 5/1/60%/+.896654%. Cohort effects vary: prior TREND_WITH discovery -.2282%, additional -3.0337%, latest +.7832%. No previous-phase gate.
## Within-episode comparison
Exact same episode, route, actual relative TP distance band (.5%,1%,2%,4%). Compare mean net of target group minus control, weight each common stratum by min group counts. Equivalent sample counts not independent pairs. All six periods previously analyzed; exploratory thresholds 24h and sign of observed move, no optimization. Comparison at/after 24h vs earlier:
| Cohort | matched net difference pp | equiv per arm | episodes (positive) | leave-one-episode-out pp |
|---|---:|---:|---|---|
|Apr/Jul|+.792973|24|8 (4)|+.1871 to +.9687|
|Mar/May|+1.688899|20|7 (6)|+1.4452 to +2.2812|
|Feb/Sep|+.674344|20|8 (5)|+.0997 to +.8584|
|All|+1.035878|64|23 (15)|+.8730 to +1.1868|
Second contrast: hourly SWAP close below first observed phase close (LONG, known start) versus at/above it. Raw 171 cases /78.36% hit /+.51297% net vs123 /69.11% /+.12331%. Within-episode matched difference Apr/Jul +1.400693pp (12 equivalent per arm, 4 episodes, 3 positive), Mar/May +2.435412pp (12,3,3), Feb/Sep +.672847pp (19,8,7). All +1.367846pp (43,15,13), leave-one-episode-out +1.0395 to +1.5023. This is relative position within observed phase, not oversold measurement or proof of reversal. Hourly close extrema, not intrabar low; price below start can represent continued deterioration. Retrospective target-band matching not live strategy.
## Decision
Preserve original engines, B7/B8 and all previous rules. Record observed phase start, preceding phase, elapsed time, signed displacement from start, adverse hourly close extreme and rebound as descriptive features. Test the two fixed contrasts on additional periods before choosing any entry gate, with exposure and episode-level dependence explicitly accounted for. The observed 305 candidates are only 35 episodes; no claim of statistically significant or robust profitability. Need genuine independent calendar and prospective journal validation. Local reproducible report b7_phase_lifecycle_audit.json and script b7_phase_lifecycle.py generated and checked, with exact source manifest hashes. No changes to app. 
