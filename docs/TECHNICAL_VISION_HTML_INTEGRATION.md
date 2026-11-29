# HTML integration for Technical Vision

The module sources and tests are already on branch `feature/technical-vision-integration-2026-11-29`.

Full app HTML (`CryptoAnalyst_StageA_S6_updated.html`) is large (~856 KB). A unified diff is in `docs/technical-vision-html.patch` (apply on tip before HTML change):

```bash
git apply docs/technical-vision-html.patch
# or
patch -p1 < docs/technical-vision-html.patch
```

What the patch does:
1. Embeds `TechnicalVisionEngine` before `runB2Analysis`
2. Calls `TechnicalVisionEngine.analyze(...)` and attaches `technicalVision` to the B2 result
3. Adds card **Техническое зрение** (`#technicalVisionCard`)
4. Adds `renderTechnicalVisionPanel`
5. Invokes render after advanced analytics panel

`production_basic_decision_unchanged: true` — BasicAnalytics LONG/SHORT/WAIT is not replaced.

Local verified HTML artifact (session): same content as after applying the patch.
