#!/bin/bash
# Makes temporary copies of the project with the Phase 1 candidate files laid over them:
#   overlay_core = access hardening only;  overlay_full = access hardening + backend sign-in step.
# The real project files are not touched.
set -e
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); P1=$ROOT/security/phase1
for kind in core full; do
  O=/tmp/authz/overlay_$kind; rm -rf $O; mkdir -p $O
  (cd $ROOT && tar cf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.oj-cache --exclude=security . ) | (cd $O && tar xf -)
  (cd $P1/candidate && tar cf - --exclude=database --exclude=REMOVED.txt . ) | (cd $O && tar xf -)
  [ $kind = full ] && (cd $P1/candidate-sign-in && tar cf - --exclude=database . ) | (cd $O && tar xf -)
  while read -r p; do [ -n "$p" ] && rm -rf "$O/$p"; done < <(grep -v '^#' $P1/candidate/REMOVED.txt)
  ln -s $ROOT/node_modules $O/node_modules
done
echo "overlays ready"
