# HTML integration for Technical Vision

The module sources and tests are already on branch `feature/technical-vision-integration-2026-11-29`.

Full app HTML (`CryptoAnalyst_StageA_S6_updated.html`) is large (~856 KB). **HTML integration is not yet implemented.** The current `docs/technical-vision-html.patch` is a planning placeholder, not an executable unified diff. Do not run `git apply` on it.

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

No verified integrated HTML artifact is currently committed to this branch. The app card and browser behavior remain pending until an actual patch is created, applied to the exact HTML blob, and tested.
