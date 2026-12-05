#!/usr/bin/env bash
set -euo pipefail
# All pinned code, in the same relative paths as the validated research runners.
cd frozen
python ../research/research/b7-core-split/prepare.py
mkdir -p tools/split-runtime
cp ../research/research/b7-core-split/{large-core,small-core}.mjs tools/split-runtime/
cp ../research/research/large-core-interpretation/interpret.mjs tools/split-runtime/
cp ../research/research/large-core-lifecycle/observe.mjs tools/split-runtime/
cp ../research/research/large-core-multiscale-r1/scales.mjs tools/split-runtime/
cp ../research/research/large-core-hierarchy-r1/hierarchy.mjs tools/split-runtime/
cp ../research/research/large-core-dynamics-r1/dynamics.mjs tools/split-runtime/
cp ../research/research/large-core-zone-memory-r2/memory.mjs tools/split-runtime/
cp ../research/research/large-core-unified-r1/unified.mjs tools/split-runtime/
cp ../research/research/b7-integrated-r1/handoff.mjs tools/split-runtime/
cp ../research/research/b7-reaction/reaction.mjs tools/split-runtime/
cp ../delivery/delivery/integrated-r1/{runtime,browser,parity,spot-preview,trading-workspace,futures-preview,direction-audit,neutral-context}.mjs tools/split-runtime/
# Copy only pinned calculator and trade journal modules into untracked paths.
mkdir -p src/core/smart-calculator
cp ../calculator/src/core/smart-calculator/*.mjs src/core/smart-calculator/
cp ../calculator/src/journal/{trade-ledger,trade-archive}.mjs src/journal/
cmp src/core/manual-risk-planner.mjs ../calculator/src/core/manual-risk-planner.mjs
git diff --exit-code
