# Horizon-Scaled Neutral Band: 2025 Development Sensitivity

The 2025 April-December BTC holdout has already been opened. This is a development-only label-definition sensitivity, not a new blind test.

It compares:
- fixed ±0.5 decision-time 1H ATR at all horizons;
- horizon-scaled ±0.5 × sqrt(horizon / 5) ATR;
- fixed ±0.75 ATR;
- fixed ±1.0 ATR.

The purpose is to test whether a constant ATR threshold creates inconsistent NEUTRAL prevalence across 5/10/20-hour labels. Every policy independently rebuilds training labels, calibration labels and post-seal evaluation labels with the same band. Features, model, optimizer and sampling remain frozen.

This experiment may inform the label design, but no threshold is promoted from this opened period. Any selected label definition must be frozen before a separate 2026 blind holdout. No PnL or profitability claim.
