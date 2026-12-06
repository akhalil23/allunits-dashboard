## Healthcare official integration candidate

- The receiver is defined once in `healthcare/candidate/lib/receiver-logic.ts`; generate its deployable shared copy with `scripts/healthcare/integration/derive.ts` after changes. Why: the deployed validation must be identical to the tested Contract validator, not a handwritten subset.
- Receiver dependencies and synthetic signed fixtures live only in `healthcare/candidate/`; no app imports receiver code or fixture payloads. Why: signing and test data must not ship in browser assets or change frozen project dependencies.
- Official activation is separate from atomic acceptance; missing activation tables allow legacy delivery only for explicit missing-table error codes, never for a network or permission error. Why: uncertainty must never silently substitute synthetic results for official reporting.
- Integration development authorized by the 6 December receiver brief is unpublished within the main project, with backend work only in unapplied candidates. Why: draft mode is unavailable, but this authorization does not permit production changes or relaxation of the selective freeze.
