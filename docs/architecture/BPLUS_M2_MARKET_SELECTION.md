# B+ M2 checkpoint — market selection controller

Date: 2026-12-01. Status: implemented on `architecture/modular-core-2026-12-01`; CI validation pending.

## Change
Instrument and timeframe changes now pass through `createMarketSelectionController`, an isolated application factory with explicit state, chart, MTF-reset, REST-load and venue-specific stream dependencies. The browser host retains DOM concerns: active-button state, delegated clicks, dynamic OKX market buttons and select options. Scanner-driven chart navigation uses the same controller as manual selection.

## Preserved behavior
- Symbol changes reset symbol-scoped MTF context; timeframe-only changes do not.
- Both changes reset chart view and start one instrument-switch REST analysis.
- OKX preview restarts the OKX ticker; the legacy branch updates the Bybit subscription.
- Invalid symbols/timeframes and duplicate selections are rejected without side effects.
- No analytical formulas, data gates, decision authority, journal schema or provider policy changed.

## Validation
The isolated test covers valid/invalid selections, no-op duplicates, MTF reset scope and correct OKX/Bybit routing. Existing scanner-core browser regression exercises BTC/ETH and dynamic SOL chart selection, scanner-row navigation and live ticker subscription. This checkpoint does not certify analytical accuracy or profitability.
