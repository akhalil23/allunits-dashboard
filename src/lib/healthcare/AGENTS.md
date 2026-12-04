# Healthcare V3 rules (owner approval of 4 Dec 2026)

- Healthcare backend work (Advisor function, database scripts, Contract 2 reader) is written only as unapplied candidates under `healthcare/candidate/` mirroring real paths. Why: saved functions and migrations reach the one live backend.
- Accepting the Healthcare draft into main needs explicit approval plus: protected-zone check clean, demonstration data and generator absent, `derive_app.py` re-run, full regression on the exact result, new freeze record. Why: development authorization is separate from production authorization.
- Demonstration and institutional Healthcare data files are never committed; they live in a git-ignored folder restored from Files. Why: nothing institutional or synthetic may reach main, its history or the public bundle.
- Healthcare roll-ups give every eligible Step equal weight (no mean of means) and never replace a missing direct Step value with Track progress; methods stay labelled provisional until approved. Why: owner decision of 4 Dec 2026.
