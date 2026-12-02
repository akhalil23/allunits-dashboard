# SP Hub 2.0 — Phase 1 closure and Phase 2 Modular Access Architecture (plan for review)

Nothing in this plan changes production until you approve each stage. No new tables, permission changes, gateway redesign, sign-in changes, password resets or account deactivations happen in this planning step.

## Part A — Phase 1 closure

**Checked on the live system now (read-only)**

- Temporary test identity: gone. 110 accounts, 110 profiles, 110 role assignments (1 admin, 1 University viewer, 80 Board, 1 Pillar Champion, 26 unit, 1 Healthcare executive). No account created on 2 Dec, none without a password, none with zero or several roles, no leftover role or profile rows, no open session for a test account.
- Test count 46 → 43: the 3 missing tests cover the deferred sign-in step (Step B). They stay with that candidate and still pass in isolation. No Step A test was removed.

**On approval (documents only, no system change)**

1. Baseline record: the deployed commit, the structure fingerprint, both schedule checksums and the evidence checksums saved as "Phase 1 protected baseline". Any later change is compared against it.
2. Closure note added to the Phase 1 collection with the two confirmations above.
3. Requirement P2-R1 recorded: a person holding several roles must see every workspace they are entitled to, never an empty page.
4. Evidence and safeguards kept as they are; nothing deleted.

## Part B — Five credential decisions (independent priority)

| # | Decision | Recommended | What it means in practice |
|---|---|---|---|
| 1 | Pillar Champion: shared or individual accounts | Individual accounts; rotate the shared password the day you approve | Needs a list of champions. Shared account is retired after handover. Individual accounts are traceable and can map to SSO. |
| 2 | 71 unused Board accounts | Suspend the 31 named ones; suspend the 40 numbered placeholders now, remove after you confirm nobody expects them | Reversible in one step. A Board member who returns asks the SP office to be reactivated. |
| 3 | Delivery channel for temporary passwords | In person or by phone from the SP office, username and password never together | Slower than email, no password in a mailbox. |
| 4 | Named contact per unit and rotation date | SP office collects 26 contacts; rotate over three working days, the 15 inactive units first, after the 1 Jan sync | One week's notice to units; support requests spread over three days. |
| 5 | Build three safeguards first: refuse weak passwords, a blocking "set your password" screen, generated temporary passwords | Approve, built and tested in isolation like Step A | Without them a rotated account can be set back to a weak password. Rotation starts only after they are live. |

Order: decision 5 → 1 → 2 → 4, all completed before any new group of users is given access.

## Part C — Phase 2 architecture

### Options compared

| Option | How it works | Strength | Weakness | Verdict |
|---|---|---|---|---|
| 1. Several rows in today's role list | Same eight roles, more than one per person | Smallest change | Role still mixes workspace, permission and scope; every new combination needs a new role and new rules | Rejected |
| 2. Scoped roles built from capabilities | A person receives grants: role + workspace + scope. Each role is a named bundle of capabilities | Covers every requirement; administrators still think in roles; rules check capabilities, so new roles need no rule changes | More structure to build and test | **Recommended** |
| 3. Capabilities granted directly to people | No roles, each permission per person | Maximum flexibility | Unmanageable and hard to review at 110+ accounts | Rejected |
| 4. Permissions carried in the sign-in token or SSO groups | Access read from the token | Natural with SSO | SSO does not exist yet; changes take up to an hour to apply; revocation is weak | Rejected as the source of truth; SSO groups may later feed Option 2 |

### Proposed entitlement model (Option 2)

- **Workspaces:** Platform, University, Healthcare. Healthcare Reporting Studio is governed on its own (below).
- **Capabilities:** small fixed catalogue, for example Platform: manage accounts, monitor sync. University: executive view, pillar view, unit view, read reports, manage reports, use advisor, tracker. Healthcare: read, manage imports, use advisor.
- **Roles:** named bundles of capabilities inside one workspace.
- **Grant:** person + role + scope (all, unit, pillar, Healthcare goal, extensible) + active flag + optional end date + who granted it and why.
- **Rules:** a person may hold any number of grants; access is the union; no grant means no access; a unit-scoped grant never widens to other units; inactive or expired grants count for nothing.
- **Administration split:** Platform admin (accounts, platform admins), University admin (University grants), Healthcare admin (Healthcare grants). No workspace admin can grant in another workspace.

### Migration mapping of the eight existing roles

| Today | Live accounts | Becomes |
|---|---|---|
| admin | 1 | Platform admin + University admin + Healthcare admin (same reach as today; can be split later by your decision) |
| university_viewer | 1 | University executive viewer, scope all |
| board_member | 80 | University Board viewer, scope all, reports limited to University and per-pillar as today |
| pillar_champion | 1 | University pillar viewer, scope all pillars as today; per-pillar scope becomes possible |
| unit_user | 26 | University unit viewer, scope = current unit |
| healthcare_admin | 0 | Healthcare admin |
| healthcare_executive | 1 | Healthcare executive viewer |
| healthcare_viewer | 0 | Healthcare viewer |

Usernames, passwords, saved sessions and history stay untouched. Suspended accounts stay suspended.

### Backend enforcement

- One decision point in the database answers "may this person do X on scope Y". Database rules and every backend function use it; nothing decides access from the browser or from token contents.
- Each backend function declares the capability it needs instead of a role list. Unknown capability, failed lookup or no grant is a refusal.
- Today's helper checks stay in place and are re-pointed at the new decision point, so existing rules keep working during the transition.
- The app asks the backend for the person's workspaces and capabilities and builds the menu from that (resolves P2-R1). Page guard stays deny-by-default.
- Snapshot pipeline, Healthcare data and calculations are not altered; only who may read them is expressed differently.

### Administrative workflow

Add or remove a grant with a reason; optional end date; no self-granting; the last Platform admin cannot be removed; every change recorded with who, when and why; a periodic access review list per workspace; suspension stays a single switch.

### Healthcare Reporting Studio

Stays a separate system with its own access list and its own administrators. A Healthcare grant in the Hub gives nothing in the Studio and the reverse. First Phase 2 step: confirm the Studio's current access rules read-only before finalizing this interface.

### SSO compatibility

Grants attach to the internal account, not to an email or username. A later identity link (institution identity → account) lets SSO replace passwords without touching grants. One person per account is a precondition, which is why the credential decisions come first.

### Controlled migration

1. Build and test in isolation.
2. Checkpoint: 1 Jan scheduled sync succeeds on the Phase 1 baseline.
3. Add the new structure to production, unused; copy the 110 assignments into grants.
4. Shadow period: old and new decisions computed side by side, differences recorded; target zero.
5. Switch enforcement, one function group at a time: admin tools, University, Healthcare.
6. New admin screens; multi-role accounts allowed.
7. Retire the old role list only after one further clean monthly sync.

### Testing

- Isolated stack only, synthetic accounts, outbound requests blocked.
- Equivalence: every existing role shape gets exactly the access it has today (the 546-check matrix repeated on old and new).
- New cases: multi-role, mixed workspaces, scope boundaries (unit, pillar, goal), expired, suspended, no grant, self-grant, cross-workspace admin attempts.
- Direct database checks per identity and table; browser checks per role and for multi-role menus.
- Snapshot reliability suite (27) and Healthcare byte-identity comparison before every stage.

### Rollback safeguards

- Stages 3–4 add only; removing them restores the baseline exactly.
- During stages 5–6 the old role list is kept current, with one switch back to the old decision path.
- Backups with checksums in Files before every stage; structure fingerprint before and after.
- Never roll back to pre-Step-A functions; correct forward.

## Technical details

- New tables (names provisional): `access_capabilities`, `access_roles`, `access_role_capabilities`, `access_grants` (user_id, role_key, scope_type, scope_value, is_active, expires_at, granted_by, reason), `access_audit_log`; later `identity_links`. All with row-level security, no browser writes; changes go through security-definer functions that check the granter's own admin capability.
- Decision function `access_can(_user_id, _capability, _scope_type, _scope_value)` (security definer, stable), keeping the `authz_may_inspect` self/admin/service restriction. `has_role`, `hc_can_read`, `hc_can_write`, `get_user_role`, `get_user_unit` become wrappers over it during transition, so the existing policies need no rewrite at switch time.
- `supabase/functions/_shared/authz.ts`: `authorize(req, roles)` gains `authorizeCapability(req, capability, scope)`; the "exactly one role" rule is replaced by the union of active grants; `Caller` returns capabilities and scopes.
- `src/lib/route-access.ts` and `AuthContext`: allow-list keyed by capability; landing page chosen from entitled workspaces.
- `user_roles` kept in sync one-way from grants until stage 7; `app_role` enum left unchanged.
- Authorization harness (`supabase/tests/authorization`) re-based on the current tree before use; `fingerprint.sql` run before each deployment.

## Decisions needed with this plan

1. Option 2 as the access model.
2. The administrator keeps all three admin roles at migration (recommended), or is split now.
3. Studio governed separately as described.
4. The five credential decisions in Part B.

## Not verified in this planning step

- The Reporting Studio's current access rules (first Phase 2 step).
- Whether the three Healthcare roles differ on any screen beyond the database rules (read is shared by all three, write is admin and Healthcare admin only).
