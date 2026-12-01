# B+2 checkpoint — chart controls controller

Status: isolated candidate on `architecture/modular-core-2026-12-01`.

The chart toolbar and display-layer event bindings are moved into `createChartControlsController`. The controller receives the existing chart and document as dependencies. It does not create another chart, data pipeline, drawing layer, or analytical calculation.

Preserved controls:
- zoom in/out with the existing scale factors and pointer anchor;
- fit/reset view;
- open the existing chart-layer details panel;
- cursor active-state toggle;
- chart display-mode selection;
- chart layer toggles and matching `aria-pressed` state.

The controller adds idempotent attach/detach so listeners have an explicit lifecycle. The modular host attaches it after creating the existing chart. The frozen Stage B fragments remain unchanged. Unit tests cover toolbar actions, state synchronization, listener cleanup and reattachment; full browser chart integration and analytical parity remain mandatory.
