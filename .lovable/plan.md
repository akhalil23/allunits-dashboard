# Healthcare automated data integration — implementation-ready proposal

Nothing in production changes until each step below is separately approved.

## What exists today (checked this turn)

- SP Hub: the dashboard reads `hc_v3_dataset_files` (two active files: institutional structure + synthetic scenario), verifies checksums, refuses withheld fields, and already understands Contract 2 publications (identity, version, idempotency key, checksum, completeness, `official`/`demonstration` class, "highest version per period is current").
- SP Hub: no receiving endpoint exists; files are loaded by a manual administrative script.
- Reporting Studio: quarters have only three states (`not open`, `open`, `closed`). There is no "published" state, no stored publication and no Contract 2 export code in its repository. Training/orientation reports are already separated from official ones by database rules.
- Therefore the missing pieces are: a publication step in the Studio, a receiver in the Hub, and the switch from the demonstration layer to official periods.

## Recommended design: publish event + small retry (sender-owned)

```text
Reporting Studio                                   SP Hub
----------------                                   ------
Quarter closed
   |
Review screen (completeness, exclusions)
   |
"Publish" (Admin)  -> immutable publication v1
   |                   (Contract 2, checksum)
   +---- signed HTTPS request ------------------>  Receiver function
   |                                               1 verify signature
   |                                               2 verify checksum + Contract 2
   |                                               3 accept only official / reporting-studio
   |                                               4 strip-check withheld fields
   |                                               5 store + switch active (one transaction)
   <---- receipt (accepted / refused + reasons) --+
Delivery status shown                              Dashboard shows "Official · Q4 2026 · v1"
Retry only while undelivered
```

Why this option: one direction, no polling, no shared session, no new infrastructure. The Studio owns publication and retries; the Hub stays passive and keeps showing the last accepted publication whenever anything fails. A Hub-side scheduled pull was considered and rejected: it adds a standing job and outbound credentials on the Hub for no benefit.

## How each requirement is met

| Requirement | Mechanism |
|---|---|
| Quarterly review and publication | Studio review screen on a closed quarter: counts of expected vs submitted items, missing reports, what is excluded; Admin presses Publish. |
| Immutable, versioned snapshots | New Studio table of publications (period, version, full Contract 2 content, checksum, publisher, time, reason). Rows can never be edited or deleted. |
| Automated secure transfer | Signed request (shared secret, timestamp, Standard Webhooks) to one Hub function; content checksum inside the envelope. |
| Validation and provenance | Hub reuses its existing Contract 2 validator, checksum and withheld-field check; stores publication id, version, publisher, published time, checksum with the data. |
| Sync status | Studio: per publication "delivered / pending / refused" with reasons. Hub: small receipt log shown to Healthcare administrators. |
| Retry | Immediate attempt with a few short retries; if still undelivered, an hourly retry that exists only while something is pending, plus a "Resend" button. Same idempotency key, so a repeat is harmless. |
| Republication and correction | Publish again on the same quarter = version n+1 with a mandatory reason. Hub keeps every version, shows the highest, marks it "Corrected". Nothing is overwritten. |
| Separation of data classes | Studio builder takes only submitted, official, non-training reports. Hub refuses anything not `official` from `reporting-studio`; a database constraint keeps official, synthetic and institutional content in separate rows. Rehearsals run only in the isolated test environment. |
| Last valid publication kept | Acceptance is all-or-nothing in one database transaction; a failed or refused delivery changes nothing visible. |
| Transition from demonstration | The first accepted official publication deactivates the synthetic scenario in the same transaction. Quarters without an official publication show "Not published", never demonstration figures. Rollback = reactivate the previous rows. |

## Essential changes

Reporting Studio (separate project; done there, I can supply the exact brief)
- One publications table + one "publish period" database function (Admin only, closed quarter only, builds the Contract 2 envelope).
- One review-and-publish panel in the existing Admin area, with delivery status and Resend.
- One server function that signs and sends; the conditional retry.
- One shared secret.

SP Hub (in a development draft, backend as unapplied candidates)
- Database script: allow a third kind `official_period` (class `official`) in `hc_v3_dataset_files` with period, version, publication id and idempotency key; one accept function; one receipt log table.
- One receiver function (signature-verified machine caller; the only function not resolved through user roles — recorded as a named exception).
- Reader: accept "structure + synthetic" or "structure + official periods", never both.
- Dashboard: class label, version and published date; "Corrected" marker; sync status for Healthcare administrators.
- Extend the existing delivery verification (`run.sh`) with accept / refuse / replay / reissue / failure-keeps-last cases.

Not needed: new services, shared sign-in, changes to University dashboards, snapshot pipeline, credential safeguards or Phase 2 (only `hc_v3_dataset_files` stays on the Phase 2 script 12 list, as already recorded).

## Decisions needed from you / stakeholders

1. Who authorizes a publication: Admin alone, or Admin after Goal Champion sign-off?
2. At the first official publication, is the demonstration removed entirely (recommended) or kept as a separately labelled view?
3. Which quarters become official: from Q4 2026 only, or also Q3 2026 (migrated, narrative only)?
4. Which reporter text may reach stakeholders (today only authorized Champion/SPOC text; original wording stays withheld)?
5. Calculation method is still labelled provisional (Step-balanced roll-up, 142 vs 156 obligations): approve before official figures are shown without that label.

Also still open from H9: verification of the Studio's deployed database and access rules before real data is connected.

## Shortest sequence

1. Studio: publications table, publish function, review panel, sender (one work package in the Studio project).
2. Hub draft: database candidate, receiver candidate, reader and labels, extended verification (one work package).
3. Rehearsal in isolation: one official test publication accepted, one synthetic/test refused, one replay, one correction, one forced failure.
4. Your approval: apply Hub database script, deploy receiver, set the shared secret on both sides, publish the Hub.
5. Publish the first official quarter from the Studio; confirm the dashboard switched and the receipt is recorded.

## Technical details

- Envelope: existing `PeriodEnvelope` (Contract 2), `schemaVersion` raised from `2.0-demo.1` to a production value; structure travels with each publication (`structureAsOf`), so structure changes are versioned with the period.
- Hub accept function: `SECURITY DEFINER`, called only by the receiver with the service key; inserts rows, deactivates superseded and synthetic rows, writes the receipt — one transaction. Unique index becomes "one active per kind and period".
- Idempotency: duplicate key with same checksum → return the original receipt; same key with different checksum → refuse.
- Receiver replies 2xx only on acceptance or exact replay; 4xx on refusal (no retry), 5xx on transient failure (retry).
- First step of work package 1 is to confirm how the 4 Dec structure export was produced, since no export code is in the Studio repository.
