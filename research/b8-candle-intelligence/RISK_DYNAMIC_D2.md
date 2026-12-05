# B8 D2 — dynamic risk probability comparison
Actual local execution on D1's 12 checksum-verified native OKX minute archives and D1 frozen reference targets. No original stop used. 2816 landmarks at 60/360/1440 minutes among mature cases not yet at target. Each hypothesis weighted equally in fitting and pooled scoring. June/Aug training (1109 rows), September calibration (600), Oct/Nov retrospective evaluation (1093 rows / 494 hypotheses), mature December diagnostic (14 rows / 6 hypotheses). Previously explored dates are not untouched holdouts.
Fixed standardized logistic C=.1, logistic recalibration C=1 on September. Base: remaining distance scaled by current volatility and remaining horizon, time remaining, volatility, initial relative target distance, side and coin. Path adds MAE/MFE relative target distance, recovery, adverse time fraction, underwater status, recent drift/adverse excursion, volatility change. All observed by closed minute +500ms. No future inputs. Outcomes: target hit by 72h; further adverse movement >=1% of current close before target or horizon, conservative same-minute order. Risk event is not a stop execution or trading policy.
## Oct/Nov results
| Outcome | Model | Brier | Log loss | AUC |
|---|---|---:|---:|---:|
| Target | September constant | .183592 | .555724 | .5000 |
| Target | September empirical elapsed-time only | .165912 | .511789 | .6693 |
| Target | Geometry | .203984 | .60809 | .6764 |
| Target | Geometry + path | .19755 | .58894 | .6843 |
| Adverse 1% | September constant | .251080 | .695308 | .5000 |
| Adverse 1% | September empirical elapsed-time only | .240577 | .674492 | .6009 |
| Adverse 1% | Geometry | .25691 | .72081 | .6292 |
| Adverse 1% | Geometry + path | .25094 | .70149 | .6325 |
Paired block bootstrap (19 UTC 72h blocks shared across coins, 5000 draws; exploratory, adjacent blocks may depend) path minus geometry Brier: target -.00644 CI [-.01181,-.00058], adverse -.00597 CI [-.01178,-.00023]. Most improvement in November. Time-only benchmark beats both models in each Oct/Nov month for target and adverse outcome. Time-only added as a sanity check after model fit, no test refitting.
Calibration shifted materially. Weighted actual target rate .7753 vs path mean .5994; actual adverse rate .4285 vs path mean .5498. Path model is not suitable for operational probabilities. Frozen September empirical target rates 60m .78784, 360m .65762, 1440m .41007; adverse .40103,.56367,.70504. These conditional rates are not causal rules to exit or delay entry. December 6 mature hypotheses too few to evaluate. No trade strategy tested, no EV claim.
## Decision
Reject operational deployment of D2. Preserve B7 unchanged. Next research candidate: paired episode-based comparisons against time-only benchmark, regime-conditioned calibration and short predeclared structural/recovery features, then new unseen periods. Do not equate time-only superiority in this retrospective experiment with universal sufficiency of time. Source Python, JSON report and CSV predictions produced and executed in conversation; this commit records results, not source integration.
