#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
# Prerequisite: synthetic local credential/access templates. Never starts or queries production.
bun install --cwd "$ROOT/healthcare/candidate" --frozen-lockfile
bun "$ROOT/scripts/healthcare/integration/derive.ts"
bash "$ROOT/scripts/healthcare/integration/setup.sh"
HC_INTEGRATION_DB=1 bunx vitest run --config "$ROOT/scripts/healthcare/integration/vitest.config.ts"
bunx vitest run src/lib/healthcare/delivery/ src/lib/healthcare/contract/contract.test.ts --maxWorkers=2
bash "$ROOT/scripts/healthcare/integration/compat.sh"
bash "$ROOT/scripts/healthcare/verify-protected.sh"
