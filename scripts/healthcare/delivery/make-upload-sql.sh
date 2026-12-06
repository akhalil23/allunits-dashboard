#!/usr/bin/env bash
# Writes the SQL that loads the two validated Healthcare V3 dataset files as the active release.
# The output contains institutional content: write it only to a private location and never commit it.
# Usage: make-upload-sql.sh <release label> [dataset folder] > private-file.sql
set -euo pipefail
LABEL=${1:?release label}; SRC=${2:-/mnt/documents/sp-hub-2.0/healthcare-v3/delivery-dataset}
[[ "$LABEL" =~ ^[A-Za-z0-9._\ -]{1,120}$ ]] || { echo "label: letters, digits, dot, dash, underscore, space only" >&2; exit 1; }
( cd "$SRC" && sha256sum -c SHA256SUMS.txt >/dev/null ) || { echo "checksum mismatch in $SRC" >&2; exit 1; }
TAG="hcv3_$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
row() { # kind class file
  local f="$SRC/$3"; grep -q "\$$TAG\$" "$f" && { echo "quote tag collision" >&2; exit 1; }
  printf "('%s', '%s', '%s', \$%s\$" "$LABEL" "$1" "$2" "$TAG"; cat "$f"; printf "\$%s\$, '%s', %s, true)" "$TAG" "$(sha256sum "$f" | cut -d' ' -f1)" "$(stat -c %s "$f")"
}
echo "BEGIN;"
echo "UPDATE public.hc_v3_dataset_files SET is_active = false WHERE is_active;"
echo "INSERT INTO public.hc_v3_dataset_files (release_label, kind, data_class, content, sha256, byte_length, is_active) VALUES"
row institutional_structure institutional institutional-structure.json; echo ","
row synthetic_scenario synthetic synthetic-scenario.json; echo ";"
echo "COMMIT;"
