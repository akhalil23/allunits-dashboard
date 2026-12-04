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
| H2 immutable publications | No publication step exists (D3) | Requirement stands; demo simulates publications in the copy only |
| H3 Studio owns values; V3 only approved derived analyses | D4, D5, D6 open | Coverage, roll-up and range are V3 derived analyses, each marked provisional |
| H4 KPI semantics | All 130 structured fields empty (D10) | Achievement stays disabled; contract carries the fields as empty |
| H5 planned/allocated/utilized, "unavailable" | Allocated/utilized built, empty (D8, D12) | Consistent |
| H6 versioned one-way feed | Contract 2 lacks several H6 items | Refined in section 4 |
| H7 viewer permissions | — | Unchanged |
| H8 pilot preserved | Audit says retire | H8 prevails |
| H9 Studio verification before real data | 15.3 checks | Still required before live data; the structure export is a one-off authorized file, not a connection |
D1, D2 are answered by your direction. D7, D9, D11, D13 stay with Healthcare stakeholders and block nothing for 17 December.

## 3. Where V3 is built: in this project or in a remix

**What I checked for the in-project option**
- The staging area appears only in the live development preview; built previews and the published site drop it. So an in-project V3 can be shown only from the editor's preview, to people signed in to Lovable with access to this project (or through a shared preview link).
- A draft of this project is the available "development branch": own preview address, cannot be published directly, deleted in one step. Main stays byte-identical to `e813513`, so the freeze check keeps passing unchanged.
- Working on main instead would mean editing frozen staging files (the staging router at least), a new freeze record and a re-run of the regression. Not recommended.
- The published site is the 2 December version; main already holds unpublished candidate work. Neither option changes that.

**Freeze policy if V3 stays in this project (draft)**
- Main is not touched; `release/verify-freeze.sh` on main remains the proof.
- The draft is exempt from the freeze but limited to a new folder `src/staging/healthcare-v3/` plus one route line in the staging router, inside the draft only.
- The draft is never accepted into main before the Phase 2 cut-over. After the demonstration it is either deleted (rollback) or ported under a new freeze record.
- The production bundle scan gains V3 and dataset markers before any later acceptance.

**Comparison**
| | A. Draft in this project, offline dataset | B. Remix, database-backed (previous plan) | C. Remix, offline dataset (recommended) |
|---|---|---|---|
| Extra effort beyond V3 itself | ~0.25 d | ~1.5 d (tables, loader, assembling function, accounts) | ~0.5 d (create, isolation check, restricted publish, Advisor function) |
| Baseline `e813513` | Untouched while the draft is not accepted | Untouched | Untouched |
| Backend | Preview still points at the live backend; safe only because V3 never calls it (enforced by the existing staging test) | Own empty backend | Own empty backend; V3 does not use it except for the Advisor |
| Institutional dataset | Sits in this project's repository beside the release candidate | In the copy's database behind sign-in | In the copy's code; the whole site is restricted |
| Demonstration access | Editor preview only: slower, depends on the development preview being awake; no stable address | Stable restricted address with sign-in | Stable restricted address (invited people sign in to Lovable) |
| AI Advisor | Not possible without a backend function or calling the live production Advisor; both are excluded by your constraints. Omitted or scripted | Full | Full, on the copy's own function |
| Rollback | Delete the draft | Delete the copy | Delete the copy |
| Path to production | Browser-side assembly must be rebuilt on the server; code ported out of staging | Server shape already built | Same screens, contract and calculations; server assembly added after the demonstration |

**Actual additional effort of a remix:** about half a day when the dataset stays offline (option C). The 1.5 days in the previous plan came from the database layer, not from the remix; that layer moves to production integration.

**Recommendation: option C.** It is nearly as fast as staying in this project, and it is the only fast option that keeps the Advisor, a stable restricted address and zero contact with the production project. Option A is acceptable only if you accept a presenter-led demonstration from the editor preview without a live Advisor.

**Isolation in option C**
| Layer | How | Checked by |
|---|---|---|
| Code | Separate project; `e813513` and its archives stay here | Freeze check here |
| Backend, accounts, secrets | The copy starts with structure only: no records, no accounts, no secret values, no scheduled jobs | Counts in the copy before any work; scan for hard-coded addresses of this project |
| Address | Unpublished at first; then published as Invite only | A signed-out request for a page and for a code file must both be refused; if not, it stays unpublished and is shown from its preview |
| Data classes | Institutional and synthetic layers in separate files, joined only when a period is assembled; provenance on every record and figure | Tests |
| Advisor | The copy's own function and AI key; context carries the class of every value | Checked in the copy |

**Structure transfer.** The Studio's chat produces a read-only, checksummed structure file (Goals, Actions, active Steps and Tracks, indicator wording and versions, budget lines, priorities, Champion and SPOC text; no accounts, Reporter names, stakeholder lists or narratives). You upload it in the copy's chat; counts and checksum are reconciled before use.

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
Guide rewritten in the screens' own words, with approved / provisional / disabled lists and a "Demonstration data" section. Advisor: context assembled on the server in the copy from the assembled period, each value carrying its class; every answer states that results are synthetic; existing grounding rules kept. Screens work without the Advisor if it is unavailable on the day.

## 8. Roadmap to 17 December
| Phase | Dates | Scope | Effort | Acceptance | Main risk → mitigation |
|---|---|---|---|---|---|
| 0 Approvals, remix, export | 5–6 Dec | Decisions below; copy and isolation check; structure file | 0.5 d | Isolation checklist passes; counts reconcile | Late export → built against the audit's counts, reconciled on arrival |
| 1 Contract and dataset | 6–8 Dec | Contract 2, validator, separate offline layers, scenario generator | 1.5 d | Invalid payloads refused; every record classed | Scenario inconsistency → generated by rules, checked by tests |
| 2 Calculations | 8–9 Dec | Section 5 as one tested module | 1 d | Each rule has a test from this plan's wording | Method dispute → provisional labels, one place to change |
| 3 Core tabs (essential) | 9–12 Dec | Snapshot, Goals, Explorer with Tracks, Quarterly, Blockers, Budget, ribbon, filters | 3.5 d | Every figure opens its records and matches the dataset | Time → Action and priority filters are first to move to desirable |
| 4 KPI, Guide, Advisor | 12–15 Dec | KPI catalogue and coverage (essential), trends and Advisor (desirable), Guide (essential) | 2 d | No achievement on institutional indicators | Advisor quality → scripted questions rehearsed |
| 5 Stabilize | 15–16 Dec | Figure-by-figure check, tablet review, rehearsal, fallback screenshots | 1.5 d | Zero failed checks; freeze check here still identical | — |
After the demonstration: server-side storage and assembly of periods, Studio publication step and endpoint, live Contract 2 reader, server-enforced Goal access, H9 verification. Later: structured targets and achievement, deadlines, decision register.

## 9. Acceptance criteria
- Functional: seven tabs, drill-down to Track, filters consistent, Guide and Advisor updated.
- Analytical: every displayed figure reproduced by an independent query on the dataset; missing never shown as zero; disabled methods absent.
- Security: copy holds no production record, account or secret; restricted visibility; no Reporter names; synthetic label on every screen and Advisor answer.
- Regression: this project identical to `e813513`; published Hub, University sync, V2 and Studio unchanged.

## 10. Decisions needed from you
1. Choose option C (remix with offline dataset, recommended), A (draft in this project, no live Advisor) or B; for C or B, create the remix.
2. Authorize the one-off structure export from the Studio (contents in section 3).
3. Extend H1 to indicators at Action, Step and Track level.
4. Default coverage view: 142 leaf items with parent-Step updates beside it (recommended), or 156.
5. Step-balanced roll-up as the provisional method (recommended), or flat mean.
6. Scenario quarters: Q3 and Q4 2026 plus Q1 2027, all marked illustrative, Q4 shown by default (recommended).
7. Names shown: Champion and SPOC text from the plan only; no stakeholder lists (recommended).
8. Advisor in the demonstration, sending plan wording to the AI service (recommended yes).
9. Showing it: published with restricted visibility (recommended) or from the preview.

## 11. Untouched
Frozen candidate `e813513` and its archives; the published Hub and its domain; University dashboards and synchronization; Healthcare V2 and the Goal 3 pilot records; the Reporting Studio (code, data, accounts); sign-in, SSO, permissions and accounts; the 1 January checkpoint; credential deployment plans.

## Technical details
- Option C: V3 under `src/healthcare-v3/` with route `/healthcare/v3` in the copy; `data/institutional/` and `data/synthetic/` as separate modules; a pure assembler builds and validates Contract 2 periods; the only backend change in the copy is its own `healthcare-advisor` function.
- First actions in the copy: row counts on every table (expect 0), account count 0, secrets without values, search for this project's backend reference in code and migrations.
- Option A instead: draft created from main; V3 under `src/staging/healthcare-v3/`; first check is that the draft's live preview host passes `isPreviewHost()`; `staging.test.ts` keeps forbidding any backend or network call.
- Calculation module is pure and takes the obligation model as a parameter; tests cover 142/156, partial-Track range, six budget cases, version breaks.
- Charts reuse the Hub's existing chart components and tokens; no University formula is imported.
