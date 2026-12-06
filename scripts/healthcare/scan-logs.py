#!/usr/bin/env python3
"""Checks that no institutional text from the Healthcare structure file appears in logs or other text files.

usage: scan-logs.py [--delete] <file or folder>...
Prints file names and hit counts only; it never prints the text it found. Exit 0 = nothing found (or, with
--delete, every file that held institutional text was removed). Images and other binary files are skipped.
"""
import json, os, re, sys

args = [a for a in sys.argv[1:] if a != "--delete"]; delete = "--delete" in sys.argv
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
structure = os.path.join(root, "src/lib/healthcare/demo/data/institutional-structure.json")
if not os.path.exists(structure):
    print("FAIL: structure file not loaded, so logs cannot be checked"); sys.exit(2)
norm = lambda s: re.sub(r"\s+", " ", s).strip().lower()
phrases, names = set(), set()
def text(v, name=False):
    if not isinstance(v, str): return
    n = norm(v)
    if name and len(n) >= 8: names.add(n)
    elif len(n) >= 20 or (len(n) >= 12 and " " in n): phrases.add(n[:60])
for g in json.load(open(structure))["data"]["goals"]:
    text(g["title"]); text(g.get("champion"), True)
    for a in g["actions"]:
        text(a["title"]); text(a.get("spoc"), True)
        for i in a["indicators"]:
            text(i.get("label")); text(i.get("originalWording")); [text(v.get("wording")) or text(v.get("reason")) for v in i["versions"]]
        for s in a["steps"]:
            for rec in [s] + s["tracks"]:
                text(rec["title"]); text(rec.get("intent")); text(rec.get("description"))
                for b in rec["budget"]: text(b.get("originalText"))
                for i in rec["indicators"]:
                    text(i.get("label")); text(i.get("originalWording")); [text(v.get("wording")) or text(v.get("reason")) for v in i["versions"]]
# Words used by the application itself are not institutional.
phrases = {p for p in phrases if not p.startswith("test-only")}
needles = sorted(phrases | names)

def files(paths):
    for p in paths:
        if os.path.isfile(p): yield p
        for d, _, fs in os.walk(p):
            for f in fs: yield os.path.join(d, f)
bad = scanned = 0
for f in files(args):
    if os.path.abspath(f) == os.path.abspath(structure) or f.endswith((".png", ".jpg", ".jpeg", ".webp", ".gz", ".zip", ".pdf", ".woff2")): continue
    try: raw = open(f, "rb").read(8_000_000)
    except OSError: continue
    if b"\0" in raw[:4096]: continue
    scanned += 1; t = norm(raw.decode("utf-8", "ignore")); hits = sum(1 for n in needles if n in t)
    if hits:
        bad += 1
        if delete:
            try: os.remove(f); print(f"removed  {f} ({hits} institutional phrase(s))"); bad -= 1
            except OSError as e: print(f"COULD NOT REMOVE {f}: {e.strerror}"); 
        else: print(f"FOUND    {f} ({hits} institutional phrase(s))")
print(f"scanned {scanned} text file(s) against {len(needles)} institutional phrases; files still holding institutional text: {bad}")
sys.exit(1 if bad else 0)
