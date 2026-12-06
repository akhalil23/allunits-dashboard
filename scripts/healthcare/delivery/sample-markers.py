"""Adds the texts and names of the earlier Healthcare sample file (read on standard input from the frozen baseline)
to the marker list given as argument, so the published-files scan proves that none of it is published any more."""
import json, re, sys
text = sys.stdin.read(); markers = set(json.load(open(sys.argv[1]))); before = len(markers)
for m in re.finditer(r"""(["'`])((?:\\.|(?!\1).)*?)\1""", text, re.S):
    v = m.group(2).strip()
    if len(v) >= 24 and " " in v and "${" not in v: markers.add(v.replace("\\'", "'").replace('\\"', '"'))
for m in re.finditer(r"""(?:champion|responsible|accountable)\s*:\s*["']([^"']{6,})["']""", text): markers.add(m.group(1).strip())
# An office name of the sample that is also part of a University unit name (public by design) cannot be told apart in the files.
units = open(sys.argv[2], encoding="utf-8").read() if len(sys.argv) > 2 else ""
shared = sorted(m for m in markers if len(m) < 24 and m in units); markers -= set(shared)
json.dump(sorted(markers), open(sys.argv[1], "w"))
print(f"earlier sample: {len(markers) - before} further texts and names searched; not searched because part of a University unit name: {shared}")
