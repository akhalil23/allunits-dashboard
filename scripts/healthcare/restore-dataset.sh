#!/usr/bin/env bash
# Restores the Healthcare V3 demonstration data files from Files into the git-ignored data folder.
# Refuses any file whose SHA-256 differs from the record kept beside it. Nothing here is ever committed.
SRC=${1:-/mnt/documents/sp-hub-2.0/healthcare-v3/dataset}
cd "$(dirname "$0")/../.." || exit 2
DST=src/lib/healthcare/demo/data
[ -f "$SRC/SHA256SUMS.txt" ] || { echo "FAIL: $SRC/SHA256SUMS.txt not found; nothing restored"; exit 1; }
( cd "$SRC" && sha256sum -c SHA256SUMS.txt >/dev/null ) || { echo "FAIL: checksum mismatch in $SRC; nothing restored"; exit 1; }
mkdir -p "$DST"
for f in "$SRC"/*.json; do cp "$f" "$DST/"; done
git check-ignore -q "$DST/institutional-structure.json" || { echo "FAIL: data folder is not ignored"; exit 1; }
echo "restored: $(ls "$DST" | tr '\n' ' ')"
