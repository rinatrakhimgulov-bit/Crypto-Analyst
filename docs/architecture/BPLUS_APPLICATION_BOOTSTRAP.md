# B+2 checkpoint — application bootstrap / composition root

Status: isolated candidate on `architecture/modular-core-2026-12-01`.

The market workspace now has one explicit composition root. It receives the existing application state, chart, provider key policy, WebSocket clients, and controller factories, then composes:
- chart controls;
- OKX live-tick handling;
- symbol/timeframe selection;
- venue-appropriate lifecycle listeners.

The root attaches and detaches the controller listeners as one lifecycle. It exposes the same `window.__BplusSelectChartMarket` integration used by the scanner and preserves the existing symbol/timeframe button state changes.

The root does not instantiate a second chart, create a second market-data pipeline, modify B1/B2 calculations, alter journal storage, or start the initial market load. The host still performs the existing initial REST load, periodic refresh and provider start after composition is attached. The journal presentation view is now an isolated UI controller over the existing journal service. Capture/import/export actions, cloud authentication/push orchestration and Google Drive backup remain separate legacy-host work and are not claimed as fully composed yet.

The frozen Stage B source fragments remain unchanged. Admission requires architecture validation, controller unit tests, exact frozen compatibility, modular/browser chart and market regressions, scanner browser and live admission.
