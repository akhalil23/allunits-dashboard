#!/bin/bash
# Makes a temporary copy of the project with the Phase 1 candidate files laid over it. The real project files are not touched.
set -e
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); CAND=$ROOT/security/phase1/candidate; O=/tmp/authz/overlay
rm -rf $O; mkdir -p $O
(cd $ROOT && tar cf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.oj-cache --exclude=security . ) | (cd $O && tar xf -)
(cd $CAND && tar cf - --exclude=database --exclude=REMOVED.txt . ) | (cd $O && tar xf -)
while read -r p; do [ -n "$p" ] && rm -rf "$O/$p"; done < <(grep -v '^#' $CAND/REMOVED.txt)
ln -s $ROOT/node_modules $O/node_modules
echo "overlay ready at $O"
