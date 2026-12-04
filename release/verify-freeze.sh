#!/bin/bash
# Reports whether the project still equals the frozen release candidate (commit recorded in FREEZE.md).
# Only this folder, roadmap.md, the plan folder (.lovable) and AGENTS.md files may differ. Exit 0 = identical, 1 = something frozen changed.
FROZEN=e8135136912a41065be47184b346730d112a0e86
cd "$(dirname "$0")/.." || exit 2
CHANGED=$(git diff --name-only $FROZEN -- . ':!release' ':!roadmap.md' ':!.lovable' ':(glob,exclude)**/AGENTS.md'; git ls-files --others --exclude-standard -- . ':!release' ':!.lovable' ':(glob,exclude)**/AGENTS.md')
if [ -z "$CHANGED" ]; then echo "identical to the frozen candidate $FROZEN"; exit 0; fi
echo "DIFFERENT from the frozen candidate $FROZEN:"; echo "$CHANGED"; exit 1
