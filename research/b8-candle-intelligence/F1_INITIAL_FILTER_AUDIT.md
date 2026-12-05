# B8 F1 — initial eligibility audit (development only)
B7 and large core frozen. F1 is a read-only B8 experiment; no decision authority and no production changes.
## Data
771 original B7 hypotheses from June, August and September 2026 BTC/ETH. R10d native minute archives run 47376361310 and frozen upper contexts run 47372456833. All six minute files verified SHA256 against their manifest; continuous minute timestamps. Outcomes: 282 TP first, 250 SL then TP, 239 no target in 72h. 8 initial trades unresolved (not counted as wins/losses). The original target is derived from the later fill, so neither target, reference fill price nor stop enters F1 predictors. Upper frame snapshots selected at or before original hypothesis timestamp, frame closure and transition availability checked; last native minute available only after close+500ms. No additional analytical timeframes introduced.
## Protocol
Compact multinomial logistic regression C=.1, standardized one-hot features (43 fitted columns): symbol, side, route, global/phase/local, existing day/h4/h1 structure, regime and protected distance ATR, previous 60-minute native range relative to price, prior 60 and 240 minute price displacement in median minute ranges and 60 minute efficiency. Labels FIRST/LATER/NONE measured within 72h of reference fill. Train June 255, calibration August 222 (32 purged whose full observation window crosses first September hypothesis), comparison September 262. No refit on comparison. Candidate probability thresholds .35,.40,.45,.50,.55,.60,.65,.70; require >=20 resolved, >=50% resolved win rate and positive realized R after modeled costs on calibration; maximize net R per original calibration hypothesis among eligible thresholds. If none, abstain. 55% remains the user's ultimate target; minimum 50% is an exploratory gate, not evidence.
## Actual results
June train baseline 102 TP/152 SL/1 unresolved, 40.16% resolved WR; August calibration 89 TP/129 SL/4 unresolved, 40.83%; September comparison 84 TP/176 SL/2 unresolved, 32.31%, -96.2999 R. August threshold results (threshold, selected, resolved WR, net R):
.35,76,28.95%,-52.0509
.40,67,29.85%,-42.5159
.45,56,33.93%,-28.4031
.50,49,32.65%,-27.8083
.55,44,34.09%,-22.3529
.60,35,37.14%,-8.8010
.65,27,44.44%,+0.5364
.70,23,47.83%,+2.3475
No eligible threshold. Policy abstains in September. Diagnostic top score quartile (not a deployable threshold): 65 resolved, 12 TP, 18.46% WR, -49.6494 R. Strong evidence against this specification. No filter promoted.
Descriptive strata over 771:
EARLY_5M n383, target 76.50%, WR39.43%, -79.5149R.
CONTROL_15M n388, target61.60%, WR34.47% resolved, -81.6187R.
IMPULSE_WITH n29, 17 TP, WR58.62%, +16.6474R; June BTC6/6 TP ETH1/2, August BTC5/12 ETH5/8, September BTC0/1 ETH0 observations. Very small and temporally concentrated; not validated, no decision authority. DOWN target58.77% WR36.20%; UP target77.16% WR37.56%. This illustrates why target reach and profitable execution must be separated.
## Next
Extend F1 descriptive comparisons to October/November with frozen conditions; no claim of independent validation as these dates were previously examined. Study F2 using causal landmarks inside cycles, including failed hypotheses and all rejected candidates; evaluate remaining reward, invalidation, future target/stop and cost at executable price. No repeated risk attempts, keep B7 unchanged. F3 only after evidence. This audit used original reference entry outcomes and assumes the original signal timing/execution contract, not live fills. Overlapping hypotheses and correlated instruments. No independent holdout, statistical confidence or positive edge claimed.