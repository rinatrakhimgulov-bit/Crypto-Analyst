# Self-Learning & Strategy Research Architecture

**Status:** Architecture proposal / deferred implementation  
**Recorded:** 2026-11-29  
**Project:** Crypto Analyst  
**Priority:** Strategic future capability; do not interrupt the current core market-analysis work to build this prematurely.

## 1. Purpose

Evolve Crypto Analyst from a chart-analysis assistant with a journal into a continuously updated, evidence-driven analytical system.

The system should:
- ingest current market data continuously and preserve its provenance;
- detect and classify market events;
- record what the application observed, which analytical model/version interpreted it, and why it produced LONG, SHORT, or WAIT;
- automatically evaluate what happened after each event;
- research recurring conditions and candidate strategies from historical and newly collected observations;
- promote only independently validated model changes into the production decision path.

This is a research and decision-support system, not an autonomous trader and not a promise of profitability.

## 2. Core engineering principle

**The journal must never directly rewrite production source code or silently change live decision rules.**

Raw observations are evidence, not instructions. Learning produces hypotheses and candidate model artifacts. A separate validation and release process decides whether a candidate may become active.

Keep two isolated paths:

1. **Production path:** stable, versioned, explainable models used for live analysis.
2. **Research path:** journal analysis, hypothesis generation, replay, statistical validation, and candidate strategy evaluation.

A research result must not affect LONG/SHORT/WAIT until it passes the defined promotion gates and is explicitly released as a new model/configuration version.

## 3. Proposed components

### 3.1 Market Data Engine

Responsibilities:
- ingest candles and relevant market data from the selected provider;
- record provider, symbol, interval, event time, receive time, quality/freshness, and source identity;
- store closed candles canonically, keyed by provider/source, symbol, interval, and candle open time;
- avoid repeatedly copying identical closed-candle windows into every journal observation;
- handle forming candles separately from immutable closed candles;
- preserve revisions/corrections and provenance rather than silently overwriting evidence;
- expose consistent, cutoff-aware datasets to analysis and replay.

Storage optimization must not destroy information. Before deduplicating or compacting existing journal records, verify backup integrity, migration completeness, and recoverability. Preserve forming-candle changes when their temporal evolution is analytically useful.

### 3.2 Event & Outcome Engine

Responsibilities:
- detect and track comparable events such as trend/structure changes, range formation, support/resistance reactions, breakouts, false breakouts, retests, impulses, and selloffs;
- create an immutable event-time snapshot containing the data cutoff, candle references, features, data-quality state, and exact engine versions;
- freeze event-time parameters such as ATR and event thresholds where required, avoiding look-ahead and retrospective threshold drift;
- automatically evaluate subsequent candles after defined horizons (for example 5, 10, and 20 candles);
- calculate forward returns, maximum favorable excursion (MFE), maximum adverse excursion (MAE), time to target/invalidity, and event lifecycle outcomes;
- retain WAIT, range, and no-trade observations, not only LONG/SHORT cases.

Separate analytical correctness from trade profitability. A direction can be correct while an entry is poor; evaluate direction, setup quality, entry timing, and executable trade outcome as distinct dimensions. Trading-performance evaluation must eventually include fees, slippage, funding, and position/risk assumptions.

### 3.3 Learning Engine

Responsibilities:
- read normalized observations, events, and completed outcomes from the journal/data store;
- deduplicate overlapping snapshots and group comparable cases by event type, market regime, symbol, timeframe, and relevant features;
- identify under-studied areas, recurring model disagreements, and error clusters;
- measure model quality and calibration using appropriate sample sizes and uncertainty estimates;
- produce explicit research findings and hypotheses with supporting sample counts, coverage, limitations, and model/data versions.

The engine must not treat raw correlation as proof of causation or turn small samples into confident probabilities.

### 3.4 Strategy Research Engine

Responsibilities:
- generate candidate rule combinations from explainable features and event definitions;
- compare candidates against simple baselines and existing production models;
- run causal historical replay without look-ahead leakage;
- use chronological train/validation/test splits and genuinely out-of-sample periods;
- test robustness across symbols, timeframes, market regimes, and different periods;
- account for multiple-testing/data-snooping risk when many candidate combinations are explored;
- reject candidates that are unstable, poorly sampled, or fail to improve on baselines.

Candidate strategies should be explainable: conditions, invalidation, applicable regimes, sample size, expected limitations, and evidence must be inspectable.

### 3.5 Model Registry & Promotion Gate

Responsibilities:
- store immutable model/configuration versions and their source code or artifact references;
- record research dataset scope, engine versions, parameters, test results, and approval status;
- support statuses such as proposed, researching, validated, rejected, shadow, active, and retired;
- compare candidate and production models in shadow mode before promotion;
- provide rollback to the previous known-good version;
- ensure every live decision can be traced to the exact model versions and data cutoff used.

No automatic production promotion by default. A candidate must pass explicit quality gates and a controlled release process. The application must never execute arbitrary generated code from journal contents.

## 4. End-to-end learning cycle

1. Ingest and validate current market data.
2. Run production analysis and save a versioned observation.
3. Detect market events and save immutable event-time snapshots.
4. Track each event through its lifecycle.
5. Automatically evaluate outcomes only when the relevant future candles have closed.
6. Normalize and group completed cases for research.
7. Prioritize research based on frequency, uncertainty, observed errors, and data gaps.
8. Generate candidate hypotheses or strategies.
9. Replay candidates causally on historical data.
10. Validate on independent chronological data and across relevant regimes.
11. Run promising candidates in shadow mode against live data.
12. Promote only after passing gates; retain version history and rollback capability.

## 5. Data model principles

At minimum, distinguish these entities:

- **Candle:** canonical market OHLCV record with source and timestamps.
- **Market observation:** immutable snapshot of the application's analysis at a specific data cutoff.
- **Event:** a detected market situation with frozen event-time context.
- **Event update:** lifecycle transition, without rewriting the original event.
- **Outcome:** measured forward result for a defined horizon and evaluation policy.
- **Research run:** dataset scope, code/model versions, parameters, and reproducible results.
- **Candidate strategy/model:** hypothesis, rules, evidence, validation results, and status.
- **Model release:** approved active configuration/version and rollback reference.

Every record should carry stable identifiers and provenance. Store references to canonical candle data where possible instead of duplicating full OHLCV windows in every observation.

## 6. Research and safety rules

- No look-ahead bias: features and thresholds must use only data available at the event cutoff.
- No silent mutation of historical observations or event-time snapshots.
- No mixing of research-only outputs with production signals.
- No win-rate or probability claims without a clearly defined outcome, sufficient sample, uncertainty, and out-of-sample validation.
- Report sample coverage, missing data, symbol/timeframe breakdown, and regime distribution.
- Preserve WAIT and non-signal cases to measure filtering quality and avoid selection bias.
- Detect overlapping events and correlated samples; do not count near-duplicate observations as independent evidence.
- Keep production models explainable and versioned.
- Keep user approval and a rollback path for production model changes.

## 7. Relationship to the current application

The current journal already captures analytical observations, candle context, and manual follow-up statuses, but it is not yet a complete self-learning pipeline. Existing constraints include bounded local journal capacity and incomplete automatic outcome evaluation. The architecture therefore requires a staged migration and expansion.

Do not delete existing journal data or deduplicate historical records destructively until:
1. a verified backup exists;
2. a migration is tested against a copy;
3. record counts, candle coverage, timestamps, and checksums are reconciled;
4. recovery has been demonstrated.

Historical research currently available for individual components (for example breakout/retest studies) is useful for validation and hypothesis formation, but must not be generalized to all LONG/SHORT decisions without additional evidence.

## 8. Suggested implementation sequence (deferred roadmap)

**Phase A — Data integrity and canonical market history**
- audit current journal and storage limits;
- define canonical candle/event/observation identifiers;
- implement non-destructive deduplication and migration tests;
- preserve forming-candle evolution where required.

**Phase B — Automatic event lifecycle and outcomes**
- formalize event schemas and event-time cutoff policy;
- automatically track lifecycle and evaluate fixed forward horizons;
- capture WAIT and non-signal cases.

**Phase C — Research dataset and Learning Engine**
- normalize and group cases;
- produce reproducible reports, error analysis, coverage and uncertainty;
- prioritize research tasks.

**Phase D — Strategy Research Engine**
- generate explainable candidates;
- implement causal replay, baselines, chronological holdouts, and robustness tests.

**Phase E — Model Registry and controlled promotion**
- version model artifacts/configurations;
- shadow-test candidates;
- release with explicit gates, traceability, and rollback.

This roadmap is intentionally deferred until the core market-analysis workflow and current development stage are stable.

## 9. Definition of success

The system is successful not because it generates many strategies, but because it can reproducibly demonstrate:
- what it observed and why;
- what happened afterward;
- where its analysis succeeds and fails;
- whether a candidate adds robust value beyond the current baseline;
- which exact model version is active and how to roll it back.

**Guiding principle:** continuously learn from the market, but change production behavior only when the evidence justifies it.
