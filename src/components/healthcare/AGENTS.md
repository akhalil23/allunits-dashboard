# Healthcare V3 screens

- Every derived figure comes from `src/lib/healthcare/calc`; a screen formats and never computes. Why: provisional methods change in one place, and the independent check compares that module.
- Tab, quarter, filters, the open list and the open record live in the address through `useHcView`. Why: a view reloads and shares exactly, and drill-downs behave the same on every tab.
- Totals and charts read `view.agg` (no status filter); only lists and the Explorer read `view.scope`. Why: a coverage figure over a status-selected subset is meaningless.
- Colours for statuses, budget classifications and indicator result states come only from `src/lib/healthcare/status.ts`; "nothing recorded" is always hatched. Why: one colour language on every tab, and missing is never read as zero.
- Each figure card carries `data-figure`, and each count opens its records through `namedList`. Why: `scripts/healthcare/browser/figures.py` reads the screen against the independent calculation.
- Method sentences in the Guide are rendered from `BASIS` in the calculation module. Why: the Guide cannot drift from the figures.
- The Advisor is the deterministic engine in `src/lib/healthcare/advisor`; it makes no network call and labels every answer synthetic. The live function exists only as `healthcare/candidate/`. Why: the production Advisor must never receive synthetic data.
- Dataset tests assert numbers and codes only, and browser checks never print page text or ARIA snapshots; run `scripts/healthcare/validate.sh` at each milestone. Why: institutional text must never reach a log; the script scans for it.
- Attainment against an illustrative target (met, partially met, not met) and its share come only from `illustrativeAchievement` and `PARTIAL_SHARE` in the calculation module; screens, Guide and Advisor print them. Why: the band rule is a demonstration convention that must change in one place.
- The full SP Hub regression is run from this draft only through `scripts/healthcare/regression-copy.sh` (a copy of the last commit in `/tmp`). Why: `supabase/tests/run-all.sh` regenerates the cut-over copies under `security/`, which must stay identical to the baseline here.

- Healthcare section explanations use the local Explanation control; keep data-bearing subtitles and essential provenance warnings visible. Why: mouse, keyboard and touch users can read methods without crowding the figures.
