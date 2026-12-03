#!/bin/bash
# Reports whether the project still equals the frozen release candidate (commit recorded in FREEZE.md).
# Only this folder, roadmap.md and AGENTS.md files may differ. Exit 0 = identical, 1 = something frozen changed.
FROZEN=d484cb33b0e7506bf2c871f21a0101c8ef3275b9
cd "$(dirname "$0")/.." || exit 2
CHANGED=$(git diff --name-only $FROZEN -- . ':!release' ':!roadmap.md' ':(glob,exclude)**/AGENTS.md'; git ls-files --others --exclude-standard -- . ':!release')
if [ -z "$CHANGED" ]; then echo "identical to the frozen candidate $FROZEN"; exit 0; fi
echo "DIFFERENT from the frozen candidate $FROZEN:"; echo "$CHANGED"; exit 1
