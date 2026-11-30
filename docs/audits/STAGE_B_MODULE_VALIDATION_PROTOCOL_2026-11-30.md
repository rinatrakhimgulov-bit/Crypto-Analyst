# Stage B module validation protocol (v1)

**Status:** protocol draft; no module is approved by this document.  
**Branch:** `research/b2-module-validation-2026-11-30`  
**Base:** Technical Vision candidate head `282a03d92426f7a5d844fab0f50ac7e5950c9f76` (PR #86).  
**Production scope:** research only. No changes to LONG/SHORT/WAIT authority, no merge to `main`, no AI branch, no Stage C work.

## 1. Why the existing historical replay is not acceptance evidence

The 2026-11-27 B2 replay demonstrates that B2-A/B/C execute on six historical series and preserve selected prefix-invariance checks. It reports raw pivot and event counts. B2-D/B2-E were exercised on only five sampled 160-candle windows per symbol/timeframe, and B2-F/B2-G on one synchronized synthetic MTF boundary per symbol. The archive ends 2025-12-05, uses a synthetic B1-valid wrapper and does not provide independent human ground truth, module-level precision/recall, or prospective directional utility.

Therefore:
- successful execution is not detection accuracy;
- prefix invariance is not proof that the detected market structure is correct;
- event counts are not precision/recall;
- a later price move cannot be used to retroactively claim that a level or signal was obvious at the cutoff;
- sampled windows cannot be presented as full-history coverage.

The prior report remains useful as a reproducibility and causal-consistency baseline, but not as module acceptance.

## 2. Validation principles

1. **Causal cutoff:** every module input is frozen at the close of the decision candle plus the declared finality lag. No future candle, pivot confirmation, zone event, or later revision may enter the feature packet.
2. **Exact provenance:** every result records provider, dataset commit/hash, symbol, timeframe, candle range, cutoff, engine version, policy version, and upstream result identities.
3. **Separate datasets:** Bybit archive and Binance USD-M archive are reported separately. Never concatenate providers to hide gaps or provider-specific behavior.
4. **No synthetic live claims:** archive replay may use an explicitly synthetic B1 admission wrapper only as a harness. It must not be described as a live B1 pass.
5. **Frozen policies:** exploratory parameter sensitivity is performed on development data. Acceptance metrics are calculated only after the candidate policy is frozen.
6. **Unique events:** repeated snapshots of one pivot, breakout, retest, or setup count as one lifecycle event for event-level metrics. Appearance counts are reported separately.
7. **No tuning on holdout:** holdout labels and outcomes remain sealed until the policy, thresholds, exclusions, and metrics are frozen.
8. **Two distinct questions:** (a) did the module correctly identify/describe the chart feature? (b) did that feature add useful information about subsequent price behavior? Passing (a) does not imply (b).
9. **No unsupported probability:** output scores or labels are not probabilities unless calibrated and validated as probabilities.
10. **Failure is a valid result:** retain negative findings, blocked cases, missing coverage, and uncertainty. Do not silently drop difficult periods.

## 3. Dataset and test matrix

Primary development matrix:
- BTCUSDT and ETHUSDT;
- 1H, 4H, and 1D;
- Bybit perpetual archive through 2025-12-05, retained as the longer historical sample;
- checksum-verified Binance USD-M archive captured at run time, with a rolling target of approximately 27,712 1H / 6,913 4H / 1,135 1D bars plus warmup. Its date range overlaps the Bybit archive; it is a separate venue/provider robustness sample, not a later-only holdout. Keep provider results separate and do not pool them.

Required strata within each series:
- sustained uptrend and sustained downtrend;
- sideways/range conditions;
- high-volatility impulse and selloff;
- low-volatility compression;
- transition and reversal periods;
- high-volume and low-volume periods.

Do not rely only on aggregate results. Publish per-symbol, per-timeframe, per-regime, and per-period metrics. Daily results with small event counts must be labelled underpowered.

Before any outcome scoring, validate OHLCV schema, timestamp grid, duplicates, gaps, candle ordering, zero/negative volume, impossible OHLC, finality, and archive checksums. Missing candles are not silently interpolated.

## 4. Module-by-module acceptance contracts

### B2-A — causal swing pivots / extrema
Measure:
- precision and recall against an independently frozen annotation set;
- price-distance error normalized by ATR;
- source-candle timestamp error;
- confirmation/availability delay in candles;
- duplicate, same-candle dual-pivot, and missed-extreme rates;
- stability under prefix replay and across volatility regimes.

Machine-generated hindsight extrema at multiple horizons may be used as a diagnostic proxy, but are not independent ground truth because they share the same OHLC input and can encode the same pivot definition. A blinded human chart sample is required for acceptance.

### B2-B — swing sequence (HH/HL/LH/LL)
Measure:
- sequence-label agreement with blinded human annotations;
- correct handling of equal highs/lows, same-candle dual pivots, missing pivots, and ambiguous transitions;
- false sequence transitions and missed transitions;
- delay from source extreme to sequence availability;
- stability when later candles are appended.

Report raw pivots separately from admitted sequence pivots. Never count an excluded ambiguous pivot as a confirmed HH/HL/LH/LL.

### B2-C — structure state and BOS/CHoCH
Measure:
- event precision/recall against blinded chart annotations;
- event direction and level agreement;
- close-confirmation timing versus wick-only crossings;
- false break, missed break, duplicate event, and late event rates;
- state agreement during trend, range, and transition regimes;
- forward outcome distributions after event availability, with overlapping events deduplicated.

A BOS/CHoCH label is a descriptive event, not a trade signal. Directional utility is a separate analysis.

### B2-D — support/resistance zones
Measure:
- zone coverage and distance to independently annotated levels, ATR-normalized;
- independent touch episodes, not repeated candle contacts;
- hold, close-break, false-break, and unresolved outcomes;
- zone age/freshness and time-to-first-touch;
- overlap/duplicate-zone rate and stability under frozen policy sensitivity.

A zone is not validated merely because price later touched it. The zone must exist at the historical cutoff and be scored against the annotation and predeclared outcome definition.

### B2-E — breakout and retest lifecycle
Measure:
- breakout detection precision/recall and confirmation delay;
- wick-only versus candle-close classification;
- retest success/failure/expiry/unresolved classification agreement;
- event identity correctness and duplicate lifecycle rate;
- post-event continuation and reversal distributions at fixed 5/10/20-bar horizons;
- adverse/favorable excursion and costs only in a separately specified execution simulation.

Report unmatched breakouts and zones. Do not condition away failures by scoring only zone-matched or completed events.

### B2-F — multi-timeframe confluence
Measure:
- correct as-of alignment and provider timestamp spread;
- exact 1D/4H/1H state agreement with each independently computed timeframe;
- conflict/partial/unestablished classification accuracy;
- stale/missing timeframe handling;
- added information versus each timeframe alone.

The existing zero-provider-time-spread wrapper is a synthetic fixture, not evidence that live feeds are synchronized. MTF acceptance requires observed provider timestamps and a declared maximum spread policy.

### B2-G — chart projection
This is a projection/rendering layer, not a predictive model. Validate:
- exact parity with upstream admitted pivots, structure events, zones, and retest lifecycles;
- no future or unavailable annotation rendered at a cutoff;
- correct source and availability timestamps;
- no duplicates, stale overlays, or mismatched IDs;
- chart-coordinate correctness, clipping, and layer visibility in browser tests.

Its acceptance is projection fidelity and usability, not win rate.

### B2-H — trendline/ray geometry

B2-H v1.1.0 admits four orientations: RISING_SUPPORT, FALLING_SUPPORT, RISING_RESISTANCE and FALLING_RESISTANCE. Support and resistance are determined by pivot side; rising/falling is determined by the sign of the fitted slope.

Measure:
- anchor agreement against blinded manual rays for all four orientations;
- anchor-price deviation against the manual candle low/high, normalized by ATR;
- touch/contact episode precision and recall;
- close-through, wick-only touch and reclaim event agreement;
- visibility/selection delay and lifetime;
- line density, duplicate geometry, and parameter sensitivity;
- future-pivot injection and prefix invariance;
- support/resistance side classification and line orientation confusion.

A large share of lines eventually breaking is not itself a defect: lines are descriptive geometry. The meaningful questions are whether the line was a defensible structure at the time, whether contacts/breaks are correctly classified, and whether the representation helps interpretation.

### B2-I — deferred from current Stage B scope

B2-I is preserved as a standalone research candidate but is not executed, displayed, manually annotated, or scored in the current Stage B work. The following criteria are retained only as a future reactivation checklist and do not gate the current Stage B completion decision.

When reactivated, B2-I should consume only admitted, active B2-H rays and closed candles. It identifies RISING_CHANNEL, FALLING_CHANNEL, RANGE_CHANNEL, SYMMETRICAL_TRIANGLE, ASCENDING_TRIANGLE, DESCENDING_TRIANGLE, RISING_WEDGE and FALLING_WEDGE. A projected apex is a geometric extrapolation of already-visible rays, not a future observation or a directional forecast.

Measure:
- channel/formation precision, recall and false/missed classifications against blinded manual labels;
- ray-pair identity, common-history length and positive channel width;
- parallelism error, width drift and convergence ratio;
- projected-apex horizon and apex-price/geometry error where independently annotatable;
- current INSIDE, WICK_TEST and close-confirmed break state agreement;
- future-candle mutation, future-line availability and prefix-invariance tests;
- pattern duplication and stability across adjacent cutoffs.

B2-I is descriptive only. It must not add LONG/SHORT score, imply a breakout direction, or turn a projected apex into a time prediction.

### B7 — explainable setup candidates

B7 converts B2-C/B2-D/B2-E evidence and candle features into BREAKOUT_RETEST, FALSE_BREAKOUT_RECLAIM, and TREND_CONTINUATION_AFTER_CORRECTION candidates. It is an analysis layer, not an execution or probability engine.

Measure:
- precision/recall and false/missed candidate rates by setup type and direction against blinded chart annotations;
- exact linkage to B2-C event IDs, B2-D zone membership, B2-E lifecycle IDs, and upstream policy versions;
- unique setup lifecycle count separately from repeated snapshot appearances; duplicate, late-discovery, and conflicting-state rates;
- CONFIRMED versus PENDING classification and availability delay from the final required evidence;
- invalidation-level correctness and reason-code completeness;
- forward outcomes at 5/10/20 bars measured strictly after candidate availability, compared with matched-cutoff EMA20/EMA50 direction and sampled no-setup EMA20/EMA50 controls;
- matched-cutoff paired outcome differences and 1R/2R invalidation/target barrier-status distributions, explicitly without fees, funding, slippage or executable-fill claims;
- no-setup EMA controls are sampled only from windows where B7 itself is VALID and ADMITTED and emits zero candidates; blocked or invalid B7 windows are not controls.
- performance by symbol, timeframe, regime, direction, and setup type, with non-overlapping event episodes and block-bootstrap intervals;
- sensitivity to candle-pattern and volume features, including ablation against the same B7 setup logic without those features.

A candidate must not be scored from its breakout candle if it only becomes available after a later retest confirmation. PENDING candidates are not counted as confirmed signals. Do not count repeated appearances of one setup as independent samples. No setup score is a calibrated probability unless separately calibrated and validated. Production LONG/SHORT/WAIT authority remains outside B7 acceptance.

### Candle and volume interpretation
The current candle/volume features are embedded in B7 and related analytics rather than a separately validated candle-recognition module. Audit:
- candle-pattern label precision/recall against blinded labels;
- body/wick/close-location measurements;
- volume ratio and expansion calculations against independently recomputed values;
- robustness to zero/near-zero baselines and anomalous volume;
- incremental information after controlling for regime and volatility.

Do not treat a named candle pattern or volume spike as inherently bullish/bearish.

### Market regime
Measure:
- per-class precision, recall, F1, confusion matrix, and abstention rate against blinded regime labels;
- transition delay and false regime flips;
- stability by asset/timeframe/volatility;
- calibration only if a probability output is explicitly claimed.

The legacy zero-RANGE behavior and v2 local-consolidation labels remain known hypotheses until blinded annotations are completed.

## 5. Ground-truth protocol

The current 64-chart pilot is stratified across Bybit and Binance, BTC/ETH and 1H/4H/1D. It is an initial annotation workbench, not a sufficient acceptance sample. Expand the sample after the pilot to include model-positive and model-negative windows across regimes. Sampling must be reproducible. Each chart:
- ends exactly at the decision cutoff;
- displays enough prior candles for context;
- hides model labels, scores, zones, and predictions;
- uses identical candle scaling and indicator visibility for every annotator;
- is assigned a random opaque ID.

Annotators mark extrema, structure transitions, meaningful zones, close-confirmed breaks, retests, all four trendline/ray orientations, candle patterns, volume anomalies, and regime labels using a written annotation guide. Channel and formation labels are excluded while B2-I remains deferred. Ambiguous cases are explicitly labelled AMBIGUOUS/UNSCORABLE, not forced into a class. Freeze annotations before revealing model output. Use two independent annotations for a subset and report inter-annotator agreement. Resolve disagreements through a documented adjudication step.

Machine hindsight labels (e.g. local extrema over 3/5/8 future candles) are diagnostic secondary labels only and must be clearly distinguished from human ground truth.

## 6. Outcome and practical-utility protocol

For every unique admitted event, record outcomes at 5/10/20 bars after event availability, not before. Report:
- direction-adjusted close return in ATR;
- positive-close rate;
- median return and quantiles;
- maximum favorable and adverse excursion;
- censored observations where the full horizon is unavailable.

Compare each module against simple baselines on the same cutoffs: no-signal/base rate, EMA direction, and the relevant single-feature baseline. Use non-overlapping event episodes for the primary comparison; overlapping appearances are descriptive only. Add block bootstrap confidence intervals by contiguous time blocks, not naive candle-level independent sampling.

Directional utility is not accepted unless it is stable across multiple periods and regimes, beats a predeclared baseline after conservative execution costs, and is replicated on a genuinely untouched prospective/forward holdout. This is not a requirement for descriptive modules such as B2-G, whose value is projection fidelity.

## 7. Required report per module

Each report must include:
- exact code commit and engine/policy versions;
- exact dataset/provider/hash and coverage;
- test universe and exclusions;
- causal cutoff and prefix-invariance results;
- confusion matrix and precision/recall/F1 where a ground truth exists;
- false positives, false negatives, duplicates, missed events, and timing delay;
- stratified metrics and sample sizes;
- outcome distributions and baseline comparisons where relevant;
- confidence intervals and known dependence/overlap;
- parameter sensitivity on development data only;
- explicit limitations and one of: APPROVED, NEEDS IMPROVEMENT, REJECTED, or NOT YET VALIDATED.

No module may receive APPROVED based only on unit tests, successful CI, event counts, or prefix invariance.

## 8. Stage B completion gate

Stage B is complete only when:
1. Every module in the active scope has an individual report and explicit status. B2-I is currently deferred and is excluded from this gate.
2. Every predictive/descriptive detection module has independent annotation evidence or is honestly marked NOT YET VALIDATED.
3. The full BTC/ETH × 1H/4H/1D matrix is covered with per-series and per-regime results.
4. Historical replay is causal, reproducible, provenance-complete, and reports missing/blocked cases.
5. Practical utility is tested separately from feature-detection correctness.
6. Known weak or unhelpful modules are corrected, downgraded, or excluded from later composition.
7. No Stage C/AI implementation begins before the owner reviews the Stage B report.

## 9. Current baseline known from repository

- Existing B2 historical replay (2026-11-27) reports full-series B2-A/B/C execution and 18/18 prefix checks across six series.
- B2-D/B2-E coverage in that report is five sampled 160-candle windows per series plus a 12-point exploratory parameter grid.
- B2-F/B2-G coverage is one synchronized synthetic zero-spread MTF boundary per asset.
- B2-H later replay reports causal prefix stability and descriptive geometry, not predictive quality.
- The Bybit archive ends 2025-12-05; Binance USD-M research data is a separate later sample.
- Historical B1 admission is synthetic in these harnesses.
- None of the above establishes blinded annotation accuracy or trading edge.

These baselines are retained as prior evidence and must not be relabelled as full Stage B acceptance.
