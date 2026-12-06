# Healthcare Dashboard V3 — build plan for this draft

Your instruction of 19:08 UTC is recorded: no further general planning, proceed with implementation. This draft is still switched to planning mode, where I cannot change project files, so this short plan is the only step left: approving it starts the build, with no further stops unless a gate fails. All checks below were read-only; nothing has been created or changed.

## Gate results so far

| Gate | Result | Evidence |
|---|---|---|
| G1 Protected paths equal the baseline | Passes, with one adjustment | Against `e813513` only `release/FREEZE.md`, `release/verify-freeze.sh`, `roadmap.md` and the plan file differ. The two `release/` files are the freeze record itself, written after the frozen commit, and are identical to main (`18945a4`). The existing freeze check reports no frozen path changed. |
| G2 Which database | This draft has its own test database | The project's draft list states it; the database and backend addresses are local to this draft; it holds 2 invented sign-ins and no real row. Healthcare pilot records are not here. |
| G2 Backend functions | Not edited, so not exposed | This draft runs its own copy of the backend functions. I cannot prove read-only where a saved function edit would go, so none is made under `supabase/functions`. Note: the draft's functions still hold the real AI and Google keys, so calling them would reach those real services. |
| G3 Published app | Protected | Published site is public, last published 2 Dec from another commit. A draft cannot be published; accepting it only adds unpublished changes to main, and would also apply any recorded database script, so none is recorded here. |
| G4 Preview protection | Protected | The draft preview answers "not authorized" without a Lovable sign-in. I created no shared link. I cannot list existing shared links from here; please confirm in the Share dialog that none exists. |
| G5 Import boundary | To build | One existing exception found: `src/pages/HealthcareAnalysisReport.tsx` (protected) imports `HEALTHCARE_GOALS` from `src/lib/healthcare/sample-data.ts`. |
| G6 No production change | Confirmed | No write, script, function deployment or synchronization change was made, and the plan needs none. |

## Structure export: independently confirmed

| Check | Result |
|---|---|
| File SHA-256 and size | Match exactly (`555b5f70…89be96`, 557,038 bytes) |
| Internal data checksum | Matches the value declared in the file |
| Recount of every declared figure | All equal: 7 Goals, 21 Actions, 98 Steps, 58 Tracks (14 Steps with Tracks), 142 / 156 obligations, per-Goal counts, 130 indicators (21 / 96 / 13), 138 versions (8 indicators with a second version), 173 budget lines (68 fixed, 105 to be determined), 7 genuine zeros, 61 positive lines, $18,470,000, 34 Steps without any line, priorities, 5 periods |
| Identifiers | No duplicate identifier; no duplicate Step code |
| Excluded content | No e-mail address, link, account reference, Reporter name, owner text or narrative text found |

Points the file itself shows, handled as follows:
- **Shape.** The file is organized differently from the 4 December specification (other field names, a `data` wrapper). The loader reads it as delivered; nothing is added.
- **No submitted-update or SPOC flags.** The file carries none, so every submission and Action-update figure comes from the synthetic layer only, and is labelled so.
- **Assignment flags.** Present for Q3 and Q4 2026 (32 items with a named Reporter, 5 with a backup). Absent for Q1 2027: shown as unknown, never as "no Reporter".
- **Q1 2027.** The file records it as "closed". Per your decision it is shown only as an illustrative future scenario.
- **Budget.** All lines are fixed or to be determined; 86 of the 105 to-be-determined lines contain numbers in their original wording and stay outside the Known Fixed Planned Budget. The estimated-range and no-budget-required classes exist on screen and show zero institutional lines. Five lines sit on Tracks of one Step that has no line of its own; they are added to that Step once. No Step holds lines at both levels, so nothing can be double-counted.
- **Indicators.** No structured target, baseline or frequency is filled on any of the 130 indicators, so no institutional attainment is calculated.
- **Progress source.** All 98 Steps are direct. Derived progress appears only in labelled synthetic illustrations.

## Four points decided as routine, stated for the record

1. **Protected-zone check.** `release/` is compared with its recorded state on main (tree `5ebe748`) instead of the baseline commit, because the freeze record necessarily differs from the commit it describes. Every other protected path is compared with `e813513`. Any other change in `release/` fails.
2. **Import boundary.** The existing import in `HealthcareAnalysisReport.tsx` is listed as the second allowed exception beside `src/App.tsx`. `sample-data.ts` keeps that export unchanged; no V3 screen reads it.
3. **Invented rows in this draft's database.** Lovable filled this draft's test database with invented example rows, including 2 invented Healthcare Goals. Today's Healthcare page would display them. V3 will not read the database in this draft at all, so they never appear. I leave the rows untouched (removing them is a database write, which is not authorized).
4. **Advisor.** A local demonstration Advisor (answers computed from the dataset, labelled as a demonstration alternative, synthetic label on every answer). The live Advisor is deferred, because the draft's copy would send plan wording to the real AI service. The updated function is written only as an unapplied candidate.

Sign-in for the demonstration: this draft signs in automatically as an invented administrator account, which can open `/healthcare`. No account is created or changed.
