# Shadow Context Enrichment

## Purpose
Enrich the read-only Shadow Decision Layer with causal context from the already integrated B2-D zone context and B2-E breakout-quality/retest outputs. This is descriptive research classification only. It does not alter BasicAnalyticsEngine or production LONG/SHORT/WAIT.

## Inputs and scope
B7 setups, Market Regime, Market Impulse, B2-D Zone Context and B2-E Breakout Quality must share snapshot ID, symbol, timeframe and analysis cutoff when admitted. Optional upstream results that are unavailable are explicitly represented as UNAVAILABLE; a VALID result with mismatched identity blocks the shadow calculation. Breakout evidence is selected only when its close timestamp is no later than the analysis cutoff.

## Context rules
- LONG evaluates nearest active resistance as its opposing zone; SHORT evaluates nearest active support.
- Opposing-zone distance is normalized by the upstream B2-D ATR: <=0.35 ATR is VERY_NEAR, >0.35 and <=0.75 ATR is NEAR, and farther/no zone is CLEAR. These are initial research buckets, not calibrated trading thresholds.
- The most recent same-direction breakout available by the cutoff contributes quality label (STRONG/MIXED/WEAK/INSUFFICIENT) and retest state (SUPPORTS/CONFLICTS/WAITING/EXPIRED/UNKNOWN).
- A very-near opposing zone or failed same-direction retest creates a shadow CONFLICT. A near opposing zone can keep an otherwise aligned setup at WATCH. A successful retest is supporting context but never independently promotes a setup.
- Missing context is not treated as positive evidence. Weak/partial breakout evidence remains descriptive.

## Safety
No probability, win rate, expected return or profitability claim is emitted. No parameter is calibrated from the current fixtures. No production signal path, order logic, risk calculation, journal schema or data provider is changed. User/browser acceptance and historical prefix replay plus threshold sensitivity remain required before any decision-path consideration.
