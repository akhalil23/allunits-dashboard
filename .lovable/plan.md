# Healthcare Dashboard V3 — revised implementation plan (planning only)

Nothing is created, changed or deployed under this plan until you approve it. All checks below were read-only.

## 1. Audit verification

**Confirmed today in the Hub**
- Frozen release: identical to `e813513` (freeze check passed).
- Pilot data: 1 Goal, 4 Actions, 13 Steps, 13 indicators, 41 budget lines, 65 updates. Every update has no status, progress, indicator value or blocker; narrative exists for Q1–Q3 only (13, 11, 11). 3 numeric indicator targets. Budget: 37 numeric lines ($5.47M), 4 non-numeric.
- Disabled methods are off in configuration (expected progress, On/Below Target, schedule variance, funding gap from zero).
- Access: Healthcare tables readable only by Healthcare roles; signed-out callers cannot run the access functions. One Healthcare executive account and one administrator exist.
- Audit defects confirmed in code: four statuses only; coverage counts a narrative comment; Budget tab shows the Goal's progress beside each Action; an unreported Goal is drawn as a zero bar; "direction validated" is fixed text.

**Confirmed in the Studio's source (read-only copy)**
Seven statuses and submission rules, optional Tracks, direct/derived progress source, four budget requirement types, six blocker categories, indicator versions, no publication step.

**Not verifiable from here**
- Every Studio count (98 Steps, 58 Tracks, 130 indicators, 173 lines, $18.47M): the Studio database is not readable from the Hub. They are reconciled against the authorized export (step 4).
- That the deployed Advisor equals its source; the production bundle scan was not re-run (it builds; last result clean on the identical frozen version).

**Discrepancies and where I do not follow the audit**
| Audit | Position in this plan |
|---|---|
| "Five" budget cases (its table has six) | Six cases, as you listed |
| $18.47M from "68 fixed lines" | 61 positive lines + 7 genuine zeros; labelled Known Fixed Planned Budget |
| Coverage "funnel" due → assigned → draft → submitted | Four independent measures side by side; no funnel |
| D5: only Tracks owe updates (142) | Both models carried; all Steps are "direct" today, so the Studio's present rule gives 156 |
| D6: Deferred exempt | Not applied; Deferred shown separately, exemption pending |
| Roll-up = flat mean over obligations | Step-balanced roll-up (section 5), provisional |
| Retire pilot tables, legacy code, Analysis Report | Nothing retired (H8 and your constraint) |
| Goal-scoped reading "retain" | Stays disabled (H7) |
| Stacked bar instead of donut | Donut for composition as on University screens; stacked bars for comparison across Goals |
| Scenario "current quarter" Q1 2027 | Future quarters shown as illustrative scenarios only |

## 2. Reconciliation H1–H9 with D1–D14
| Hub decision | Audit | Result |
|---|---|---|
| H1 identifiers; indicators at Action level | Indicators exist at Action, Step and Track; Step codes repeat on archived Steps | Keep record IDs as keys. H1 needs extending to three indicator levels (your approval) |
| H2 immutable publications | No publication step exists (D3) | Requirement stands; the demonstration simulates publications in the offline dataset only |
| H3 Studio owns values; V3 only approved derived analyses | D4, D5, D6 open | Coverage, roll-up and range are V3 derived analyses, each marked provisional |
| H4 KPI semantics | All 130 structured fields empty (D10) | Achievement stays disabled; contract carries the fields as empty |
| H5 planned/allocated/utilized, "unavailable" | Allocated/utilized built, empty (D8, D12) | Consistent |
| H6 versioned one-way feed | Contract 2 lacks several H6 items | Refined in section 4 |
| H7 viewer permissions | — | Unchanged |
| H8 pilot preserved | Audit says retire | H8 prevails |
| H9 Studio verification before real data | 15.3 checks | Still required before live data; the structure export is a one-off authorized file, not a connection |
D1, D2 are answered by your direction. D7, D9, D11, D13 stay with Healthcare stakeholders and block nothing for 17 December.

## 3. Selective freeze: assessment and revised policy

**Assessment.** A selective freeze is sound. Healthcare is already separate from the University screens and the monthly synchronization in code; I found five shared points, all manageable:

| Shared point (verified) | Risk | Safeguard |
|---|---|---|
| Publishing: the credential safeguards and Phase 2 are released from main, and the site is public | Unfinished V3, or a dataset bundled in code, would go live with the next release | V3 is developed in a draft of this project; main stays the release line |
| `HealthcareSidebar.tsx` is a pinned source of a Phase 2 cut-over copy | Changing it stops the candidate from assembling | Allowed in the draft; the copy is regenerated and the regression re-run when V3 is accepted |
| `App.tsx` route table (also replaced by both candidates) | Route or guard regression | Not edited; V3 keeps the `/healthcare` address and page file |
| Advisor function: uses the shared access helper, has generated candidate copies, and saved functions reach the live backend | Unapproved live change; candidate fingerprints break | Advisor changes are written as a staged candidate; deployment is a production step |
| Shared screen parts, theme, sign-in role lookup, build settings, packages | University regression | Used as they are, never edited; new visuals live in the Healthcare folders |
No shared code exists between Healthcare and the monthly synchronization.

**Revised policy**
1. **Baseline.** `e813513` stays immutable: commit, archives and checksums in Files are never altered. It remains the version from which credential safeguards and Phase 2 are released until a new record replaces it.
2. **Protected zone** (changes only for a genuine defect, then full regression and a new record): `security/`, `supabase/` (functions, migrations, tests, settings), `release/`, `src/staging/`, and everything in `src/` outside Healthcare, including `App.tsx`, sign-in, role lookup, page guard, shared screen parts, theme, existing tests, packages and build settings.
3. **Open zone** (development allowed now): `src/components/healthcare/`, `src/lib/healthcare/`, `src/pages/HealthcareDashboard.tsx`, the Healthcare Advisor hook, new Healthcare tests, and documents.
4. **Staged-only zone** (may be written, never applied): Advisor function changes, integration database scripts and the Contract 2 reader, kept as candidates mirroring real paths, as the security candidates are.
5. **Two authorizations.** Development = work in the draft inside the open and staged-only zones. Production = each of: accepting the draft into main, publishing, deploying a function, applying a database script, loading data, connecting the Studio. Each needs your explicit approval.
6. **Acceptance into main** requires: protected-zone check clean; demonstration dataset removed from the code; cut-over copy regenerated; full regression passed on the exact result; new freeze record with a change list against `e813513`. Not during the credential deployment window nor 28 Dec – 2 Jan.
7. **Rollback.** Development: delete the draft, or restore any file from `e813513`. Production: V3 acceptance is app-only (no database or function change), so the previous published version is restored in one step.

**Safeguards added in the draft**
- A protected-zone check: any difference from `e813513` outside the open zone fails.
- An import-boundary test: Healthcare may import only shared screen parts, theme and the role lookup; nothing outside Healthcare may import it, except the existing route.
- The existing 73 app tests, type check and published-bundle scan (with V3 dataset markers) on every milestone.

| Can proceed now (after your approval) | Stays gated |
|---|---|
| Evolving V2 into V3 in place, in the draft | Accepting or publishing V3 |
| Contract 2, validator, calculations, Guide, tests | Advisor function deployment |
| Offline institutional and synthetic dataset, in the draft only | Any database script, data load or real Healthcare data (H9) |
| Integration architecture and staged candidates | Studio publication step, endpoint, live connection |
| Demonstration from the draft's preview | Credential safeguards, Phase 2 cut-over, 1 January checkpoint, SSO: unchanged conditions |

**To confirm first, because I cannot verify it without creating the draft:** whether the draft gets its own empty backend or uses the live one. If its own: demonstration accounts are created there and the Advisor can be updated there. If the live one: V3 reads only the offline dataset, sign-in uses an existing Healthcare account, and the Advisor keeps today's rules with the synthetic label added by the screen. Stop condition: any write reaching production.

**Demonstration access.** The draft's preview opens only for people signed in to Lovable with access to this project, or through a password-protected shared link. The dataset never enters main or the public site.

**Structure transfer.** The Studio's chat produces a read-only, checksummed structure file (Goals, Actions, active Steps and Tracks, indicator wording and versions, budget lines, priorities, Champion and SPOC text; no accounts, Reporter names, stakeholder lists or narratives). You upload it in the draft's chat; counts and checksum are reconciled before use.

A remix remains the fallback only if the draft check fails.

## 4. Data contract and dataset
One shape, Contract 2, for the demonstration and the future feed. Refinements to the audit's proposal:
- Publication identity and idempotency key; schema version separate from contract version; named checksum method; completeness counts (items sent must equal counts declared).
- Data class and provenance on every record and on every derived figure (institutional, synthetic, derived), plus scenario name and generation date.
- Quarter reporting mode: structured, narrative-only, or illustrative.
- Each item states its obligation under both models (leaf; Step-and-Track) and whether it has a named Reporter (yes/no, never a name).
- Budget: an explicit "no line recorded" state, so missing is never an empty list.
- Indicator: full version list with effective quarters; result state including "no result".
- Whole payload refused on any failure; replaced versions kept but never shown as current.

Dataset: the institutional layer from the export; the synthetic layer per the audit's scenario (7 storylines, 142-obligation mix, re-issued quarter), with illustrative targets and budget execution only in the synthetic layer.

## 5. Methodology (all provisional until approved; documented in the Guide)
| Topic | Rule |
|---|---|
| Statuses | Seven as reported + Not Reported; one colour each on every tab; Deferred neutral |
| Submission coverage | Obligations with a submitted structured update ÷ obligations. Default 142 leaf items; parent-Step updates shown beside it (n of 14); 156 view available |
| Assignment coverage | Obligations with a named Reporter ÷ obligations; never read as "cannot report" |
| Action SPOC coverage | Actions with a submitted update ÷ 21; never added to the above |
| Narrative | Migrated narrative counted apart; Q1–Q2 2026 marked narrative-only |
| Step progress | Per configured source: direct = the Step's own value; Track mean shown beside it as derived, with "n of m" and the possible range when Tracks are silent |
| Roll-up | Step-balanced: Tracks → Step → Action → Goal, each Step counting once; always with counted/total; flat alternative described in the Guide |
| SPOC progress | Shown beside the roll-up, never merged |
| Signals | Reported At Risk, Blocked status, blocker flag and derived attention signals are four separate counts |
| Budget | Six cases; ratios only on lines holding both values; Action progress beside Action budget |
| KPI | Three levels, verbatim wording, versions respected in trends; achievement only on synthetic illustrative targets, labelled |
| Disabled | Expected progress, On/Below Target, weighted completion, risk index, timeliness, carry-forward |

## 6. Tabs
| Tab | Main visuals | Opens |
|---|---|---|
| Executive Snapshot | Six cards; seven-status donut; reported progress by Goal with coverage and a distinct "not reported" mark; what changed; budget by case | Filtered lists |
| Goals Overview | Seven-Goal comparison table with stacked status bars, coverage, blockers, budget cases | Goal Explorer |
| Goal Explorer | Goal → Action → Step → Track; Action update; indicators; budget lines; history | Item detail |
| Quarterly Execution | Four coverage measures by Goal; obligations without an update; narrative-only quarters | Item |
| Decisions & Blockers | Blockers by six categories and quarters standing; Blocked; At Risk; Deferred; Action challenges | Item |
| KPI Intelligence | Catalogue by level; readiness; result states; versions; trends within a version | Indicator |
| Budget Intelligence | Six cases; by Goal, year, Action concentration; execution panel | Lines |
Persistent data ribbon (source, quarter, version, "Synthetic demonstration data"); filters for quarter, Goal, Action, priority, status, level kept in the address. Desktop and tablet.

## 7. Guide and Advisor
Guide rewritten in the screens' own words, with approved / provisional / disabled lists and a "Demonstration data" section. Advisor: context built from the assembled period, each value carrying its class (server-built context is a production step); every answer states that results are synthetic; existing grounding rules kept. Screens work without the Advisor if it is unavailable on the day.

## 8. Roadmap to 17 December
| Phase | Dates | Scope | Effort | Acceptance | Main risk → mitigation |
|---|---|---|---|---|---|
| 0 Approvals, draft, export | 5–6 Dec | Decisions below; draft and backend check; protected-zone check; structure file | 0.5 d | Draft check passes; counts reconcile | Late export → built against the audit's counts, reconciled on arrival |
| 1 Contract and dataset | 6–8 Dec | Contract 2, validator, separate offline layers, scenario generator | 1.5 d | Invalid payloads refused; every record classed | Scenario inconsistency → generated by rules, checked by tests |
| 2 Calculations | 8–9 Dec | Section 5 as one tested module | 1 d | Each rule has a test from this plan's wording | Method dispute → provisional labels, one place to change |
| 3 Core tabs (essential) | 9–12 Dec | Snapshot, Goals, Explorer with Tracks, Quarterly, Blockers, Budget, ribbon, filters | 3.5 d | Every figure opens its records and matches the dataset | Time → Action and priority filters are first to move to desirable |
| 4 KPI, Guide, Advisor | 12–15 Dec | KPI catalogue and coverage (essential), trends and Advisor (desirable), Guide (essential) | 2 d | No achievement on institutional indicators | Advisor quality → scripted questions rehearsed |
| 5 Stabilize | 15–16 Dec | Figure-by-figure check, tablet review, rehearsal, fallback screenshots | 1.5 d | Zero failed checks; freeze check here still identical | — |
After the demonstration: server-side storage and assembly of periods, Studio publication step and endpoint, live Contract 2 reader, server-enforced Goal access, H9 verification. Later: structured targets and achievement, deadlines, decision register.

## 9. Acceptance criteria
- Functional: seven tabs, drill-down to Track, filters consistent, Guide and Advisor updated.
- Analytical: every displayed figure reproduced by an independent query on the dataset; missing never shown as zero; disabled methods absent.
- Security: no production write; dataset absent from main and the public site; no Reporter names; synthetic label on every screen and Advisor answer.
- Regression: main identical to `e813513`; protected zone unchanged in the draft; published Hub, University sync, V2 and Studio unchanged.

## 10. Decisions needed from you
1. Approve the selective freeze policy (section 3) and development of V3 in a draft of this project.
2. Authorize the one-off structure export from the Studio (contents in section 3).
3. Extend H1 to indicators at Action, Step and Track level.
4. Default coverage view: 142 leaf items with parent-Step updates beside it (recommended), or 156.
5. Step-balanced roll-up as the provisional method (recommended), or flat mean.
6. Scenario quarters: Q3 and Q4 2026 plus Q1 2027, all marked illustrative, Q4 shown by default (recommended).
7. Names shown: Champion and SPOC text from the plan only; no stakeholder lists (recommended).
8. Advisor in the demonstration, sending plan wording to the AI service (recommended yes).
9. Showing it from the draft's preview, signed in to Lovable (recommended) or by password-protected link.

## 11. Untouched
Frozen candidate `e813513` and its archives; the published Hub and its domain; University dashboards and synchronization; Healthcare V2 and the Goal 3 pilot records; the Reporting Studio (code, data, accounts); sign-in, SSO, permissions and accounts; the 1 January checkpoint; credential deployment plans.

## Technical details
- Draft created from main (`18945a4`, identical to `e813513` in all frozen paths). New `release/verify-protected.sh`: `git diff --name-only e813513` must list only open-zone and staged-only paths.
- V3 data source: `src/lib/healthcare/contract/` (Contract 2 types, validator, assembler) and `src/lib/healthcare/demo/` (`institutional/`, `synthetic/` as separate modules). The provider reads assembled periods only; the pilot-table reader stays for production until the feed exists.
- Staged candidates under `healthcare/candidate/` mirroring `supabase/functions/healthcare-advisor/` and database scripts; nothing saved under `supabase/`.
- `HealthcareSidebar.tsx` keeps the three lines `derive_app.py` rewrites, so regeneration at acceptance is mechanical.
- Calculation module is pure and takes the obligation model as a parameter; tests cover 142/156, partial-Track range, six budget cases, version breaks.
- Charts reuse the existing chart components and tokens; no University formula is imported.
