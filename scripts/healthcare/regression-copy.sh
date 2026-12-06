#!/usr/bin/env bash
# Runs the complete SP Hub regression (supabase/tests/run-all.sh) for the Healthcare draft WITHOUT touching the project:
# the suites regenerate the cut-over copies under security/, so they run on a copy of the committed tree in /tmp.
#   scripts/healthcare/regression-copy.sh <evidence folder under /mnt/documents>
# Isolated: each suite starts its own local database and services on 55xxx ports; nothing reaches production.
# Needs a complete PostgreSQL (the sandbox's own lacks the text-search library), taken from nix.
set -u
cd "$(dirname "$0")/../.." || exit 2
OUT=${1:?evidence folder}; ROOT=$(pwd); COPY=/tmp/hc-regression/tree
[ -z "$(git status --porcelain)" ] || { echo "REFUSED: commit first, the copy is taken from the last commit"; exit 2; }
HEAD=$(git rev-parse HEAD); BEFORE=$(git status --porcelain | sha256sum)
rm -rf /tmp/hc-regression; mkdir -p "$COPY"; git archive HEAD | tar -x -C "$COPY"
ln -s "$ROOT/node_modules" "$COPY/node_modules"
cp "$ROOT"/src/lib/healthcare/demo/data/*.json "$COPY/src/lib/healthcare/demo/data/" 2>/dev/null
# The copy reads the project's history (read-only commands only: rev-parse, status, diff, archive) and never writes to it.
echo "gitdir: $(git rev-parse --absolute-git-dir)" > "$COPY/.git"; export GIT_OPTIONAL_LOCKS=0
# The suites must see nothing of this draft's own backend: every database and backend variable is removed.
for v in $(compgen -e | grep -E '^(PG|SUPABASE_|VITE_SUPABASE|DATABASE_URL|LOVABLE_API)'); do unset "$v"; done
# The report-file tests need the pinned open-source storage server; cloning is not available here, so its release archive is downloaded.
TAG=$(sed -n 's/^STORAGE_TAG=\([^;]*\);.*/\1/p' "$COPY/supabase/tests/integrated/storage.sh"); S=/tmp/storage-svc
if [ ! -f $S/src/dist/start/server.js ] || [ "$(cat $S/tag 2>/dev/null)" != "$TAG" ]; then
  rm -rf $S; mkdir -p $S/src
  curl -fsSL "https://github.com/supabase/storage/archive/refs/tags/$TAG.tar.gz" | tar -xz --strip-components=1 -C $S/src || { echo "storage server archive not available"; exit 2; }
  ( cd $S/src && nix shell nixpkgs#nodejs_latest -c sh -c 'npm ci --no-audit --no-fund --engine-strict=false && npm run build' ) > $S/build.log 2>&1 || { echo "storage server build failed (see $S/build.log)"; exit 2; }
  echo "$TAG" > $S/tag
fi
chmod -R a+rX /tmp/hc-regression
nix shell nixpkgs#postgresql_17 -c bash "$COPY/supabase/tests/run-all.sh" "$OUT"; rc=$?
{ echo "source commit $HEAD (copy in $COPY; the project tree was not used)"; echo "files the suites changed inside the copy:"; ( cd "$COPY" && git status --porcelain | grep -v node_modules ); } > "$OUT/COPY_RUN.txt"
unset GIT_OPTIONAL_LOCKS; [ "$(git status --porcelain | sha256sum)" = "$BEFORE" ] && [ "$(git rev-parse HEAD)" = "$HEAD" ] && echo "project tree unchanged by the run" | tee -a "$OUT/COPY_RUN.txt" || { echo "PROJECT TREE CHANGED BY THE RUN" | tee -a "$OUT/COPY_RUN.txt"; rc=1; }
bash scripts/healthcare/verify-protected.sh | tee -a "$OUT/COPY_RUN.txt" || rc=1
exit $rc
