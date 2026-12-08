# Unapplied official Healthcare receiver

Deployed to the live backend on 8 Dec 2026 with official mode off (record: `release/HEALTHCARE-INTEGRATION.md`); activation is not authorized. Database candidate: `database/02_hc_official_publications.sql`; function candidate: `supabase/functions/healthcare-receiver/`.

`bun install --cwd healthcare/candidate --frozen-lockfile`, then `bun scripts/healthcare/integration/derive.ts` regenerates the deployable validator/receiver bundle. Run `scripts/healthcare/integration/run.sh` after the synthetic credential and access templates are available locally. Tests never need production credentials.

At separately approved deployment, configure HS_HUB_SIGNING_SECRET and HS_PUBLICATION_ENVIRONMENT=production; disable user-token verification for healthcare-receiver only. The Studio privately configures its exact HTTPS endpoint in HS_HUB_RECEIVER_URL. Standard Webhooks signing is mandatory.

The table gate remains false until a separately authorized call to hc_set_official_mode(true, accepted_key, accepted_checksum, authorization_reason). Retain the demonstration files. Rollback SQL refuses once any publication exists; thereafter disable the read gate or correct forward, never destroy history.

Future capability cut-over must preserve both Healthcare read access and administrator receipt permission in these new tables, regenerate/retest the exact candidates, and carry /hub forward. Existing frozen candidates have not been changed.
