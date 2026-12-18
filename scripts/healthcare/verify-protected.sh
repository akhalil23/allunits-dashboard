#!/usr/bin/env bash
# Healthcare V3 selective freeze check (owner approval of 4 Dec 2026).
# Exit 0 = every protected path equals the immutable baseline; exit 1 = something outside the open zone changed.
# Open zone: Healthcare folders, the Healthcare page and Advisor hook, healthcare/candidate/, scripts/healthcare/,
# roadmap.md, AGENTS.md files, .lovable/. release/ holds the freeze records written after the frozen commit: the two
# baseline files as recorded on main and the Healthcare V3 acceptance record, each pinned by checksum.
BASE=e8135136912a41065be47184b346730d112a0e86
cd "$(dirname "$0")/../.." || exit 2
git cat-file -e "$BASE^{commit}" 2>/dev/null || { echo "FAIL: baseline commit $BASE is not available"; exit 2; }

OPEN='^(src/components/healthcare/|src/lib/healthcare/|src/pages/HealthcareDashboard\.tsx$|src/hooks/use-healthcare-advisor\.ts$|healthcare/candidate/|scripts/healthcare/|roadmap\.md$|\.lovable/|(.*/)?AGENTS\.md$)'
CHANGED=$( { git diff --name-only "$BASE" -- . ':!release'; git ls-files --others --exclude-standard -- . ':!release'; } | sort -u )
OUTSIDE=$(printf '%s\n' "$CHANGED" | grep -v '^$' | grep -Ev "$OPEN")
# Authorized exceptions, each accepted only with this exact content (any other edit of these files, and any other
# protected path, fails the check):
#  - owner decision of 5 Dec 2026: the administrator's analysis page no longer embeds the earlier Healthcare sample;
#  - owner decision of 6 Dec 2026: the one additive database change creating hc_v3_dataset_files (script, snapshot,
#    journal with exactly one entry appended).
#  - owner decision of 6 Dec 2026 (08:26 UTC): the platform-generated type description of hc_v3_dataset_files
#    (37 added lines, nothing else).
#  - owner decision of 6 Dec 2026 (10:15 UTC): the SP Hub home page, frontend navigation and routing only (one
#    route, the /hub rule and the administrator's landing, one Admin Panel menu entry, three new files, their tests);
#    record: release/SP-HUB-HOME.md; Healthcare landing/title correction authorized 8 Dec 17:28 UTC.
#  - owner authorization of 8 Dec 2026 (16:40 UTC): the Healthcare integration backend (two additive migrations with
#    their snapshots and journal entries, the regenerated type description, the healthcare-receiver function and its
#    one settings block); record: release/HEALTHCARE-INTEGRATION.md.
#  - owner decision of 13 Dec 2026 (10:11 UTC): open quarters may be published (migration 0007 replacing the receiving
#    procedure with one condition changed, regenerated receiver logic); same record, addendum of 13 Dec.
#  - platform-generated preview sign-in helper rewritten by the platform on 8 Dec 2026 (one line, commit 138ae98);
#    same record; accepted by the owner on 8 Dec 2026 (16:46 UTC).
#    Rewritten again by the platform on 13 Dec 2026 (commit 852dbba); accepted by the owner on 13 Dec 2026 (10:20 UTC).
#  - owner approval of 17 Dec 2026, continued 18 Dec: restricted frontend SAML pilot; no backend changes.
#  - owner authorization of 18 Dec 2026 (09:45 UTC): account-creation guard applied (migration 0008, ticket-aware
#    admin-reset-password in the live, credential and regenerated cut-over copies, its isolated test); same record.
EXCEPTIONS="drizzle/migrations/0008_sp_hub_sso_account_creation_guard.sql f88c51bfb3159a84c73b4d1f3b4fff84dcde641e31662c2cb87a5b75a25d86c6
drizzle/migrations/meta/0008_snapshot.json 3602e9af48cfe1816ebbaae244c8313082056ed3e993c8d2d8e6c322ef8fb969
security/phase1/candidate-credentials/supabase/functions/admin-reset-password/index.ts 52109b40e4f1280415c29a3f750a159158e771c40c90d07bcb58bb4024c26769
security/phase2/cutover/BASE_SHA256.txt aa3a58d3dc2c72fe2b7bdcc2d1e2bf5b0599e331f959760ed8fa2e4d1f0ef0d3
security/phase2/cutover/supabase/functions/admin-reset-password/index.ts 87e6edb0aa7c6682fd3050f7a49f50f303180d65bc0266a3a0ddb14515b6b81f
supabase/functions/admin-reset-password/index.ts ae05382f4c0f5566fc2f5075c9888d5069c2916d260183be0086acfda143a8b7
supabase/tests/credentials/sso_guard.sh f29e198c464a72663364d8e4cc417b0ac2f296dcc377396eaebc7a0d61731d76
supabase/tests/credentials/sso_guard_rules.sql c263594df19fc6dc7e0867fe555fe97c20974fc82862ce7a4db564fb55532c55
supabase/tests/credentials/sso_guard_test.ts bda37ef0a369260a3f9de2611c5851a917b437033cd5219c7746bc5d1d767a3b
security/phase1/candidate-sign-in/database/sp_hub_sso_guard.sql f88c51bfb3159a84c73b4d1f3b4fff84dcde641e31662c2cb87a5b75a25d86c6
src/components/auth/SsoPilot.tsx 1bf8d784a4a6822836b5865511a250de331be1dc1d68c96ca23de9811a9d2f35
src/lib/sso-pilot.ts 5d283bc981f231458258ee262bf2f7d60f188785bc8a763054eecbe73f5bd44e
src/pages/Login.tsx f5c64b8d3379420500d2fb423fe2e5d114f24ed986cc86900629887a93c7cdc6
src/test/sso-pilot.test.ts 7d414d3882662b11af55a1acb87594a8f6ed0766a103c5805e116692a4e04483
src/pages/HealthcareAnalysisReport.tsx f1dc5d3b57762dd1faa1a005c5d0a4ca6cf1efc57749057ff8e56b43f89e6fa4
drizzle/migrations/0004_healthcare_v3_secure_dataset_delivery.sql b94464a626f0cf20c121b468058ad0a2732ad8927168dcea7f41e7e1455e938f
drizzle/migrations/meta/0004_snapshot.json 59907559634afa1a310472954f0f5f4f810d196846163c0d4472a3b85853c47a
drizzle/migrations/meta/_journal.json 5b8430c89acf1c55daa98eb237aa0a61cc3f8029604bbc5264846ab8b357a15c
src/integrations/supabase/types.ts 31710149b538f864f4d74eabc6c7a7247a650add4879b801393dc38291f75242
src/lib/route-access.ts 63423f13d8cb3446410748139c3b72138625797429e0eb2bce3619095bc95694
src/App.tsx c89854df12ffb4b290f7fb0c5c925808b9454ca7839a4a68b327cce50c36fdb3
src/pages/AdminPanel.tsx ebcb09fa8b828b361de41ad2ee5f5fdaf3eae0efa2376fd24d4e93c393b5d658
src/pages/Hub.tsx 3bed4beb88233b7e3e9e3f6ad4fe9b6fbf17f7b72c0c7b4ab4960ad62b8ac6a9
src/components/hub/HubParts.tsx f336d5565f8305bade48674538a25f5b8282918e9c911f92ff596b2350430b18
src/components/hub/healthcare-hub.css df946cbd8eea0363c50c1d0e786e897cde50ed6cae4fb0d9dd8151602d9cc521
src/lib/hub-destinations.ts 9ad85168dc815cbd1bcfea00064e38cf5136c4a55fad5bf2dca70619177b9132
src/test/route-access.test.ts ec541c110b4411eb5d55e6bf9c92d3263c79dc94b91f5d2f88793178104382ed
src/test/hub-destinations.test.ts 84fadb37c84cc7a250d660c827f63981677046a8eb738e0cca5595477782b56c
drizzle/migrations/0005_hc_official_publications.sql cbe59069358c7fd607b073788220ed724a3908bb431c7b59fd0c924a0194d208
drizzle/migrations/meta/0005_snapshot.json 0eda52bdc3a4666dd2e86314f2b59f7540a7df29e65d75ed9b1df9cb708b2400
drizzle/migrations/0006_hc_official_privileges.sql 6cab1f082fe492588819b779e012567225b8b5fe4bc3e18e932f07ec133ad990
drizzle/migrations/meta/0006_snapshot.json f65a6e9d9f8db7ac79535de1377a5483907d6e31577d0987d724a395e3f4b20a
drizzle/migrations/0007_hc_official_open_periods.sql b7d1b754a17de9303f2983e3dc3c8b4bb8e8460dcd27d2bb09e52f2738c38e99
drizzle/migrations/meta/0007_snapshot.json d4b3451fb6e5f9ca7fce302eaf892043709458c61c2debda601ba4e2a68e782c
src/integrations/supabase/previewAuthStorage.ts 0855688980acece5ecb074d6a9eb3d22f6b0ce0789ee403089569a6cfdd8f564
supabase/config.toml 6d067058d6b4cce87cc32698da84e74f0db3a5db6e5e1cf678499fe6473ea8ec
supabase/functions/healthcare-receiver/index.ts b1aa3650adff6f49e07fb5a1881a09cb6f30de70c0c0ccf33b9046612674855f
supabase/functions/healthcare-receiver/_shared/logic.ts 6639be3379bbd124d662d0614bab4d661d51414ffc19e4de5c882bbaa2743500"
EXC_COUNT=0
while read -r EXC_PATH EXC_SHA256; do
  if printf '%s\n' "$OUTSIDE" | grep -qxF "$EXC_PATH" && [ "$(sha256sum "$EXC_PATH" 2>/dev/null | cut -d' ' -f1)" = "$EXC_SHA256" ]; then
    OUTSIDE=$(printf '%s\n' "$OUTSIDE" | grep -vxF "$EXC_PATH"); EXC_COUNT=$((EXC_COUNT+1))
  fi
done <<EOF_EXC
$EXCEPTIONS
EOF_EXC
EXC_NOTE=""; [ "$EXC_COUNT" -eq 0 ] || EXC_NOTE="; $EXC_COUNT authorized exception(s) pinned by checksum (analysis page; dataset table migration and its generated type description; SP Hub home page; Healthcare integration backend)"

RELEASE_PINS="release/FREEZE.md a21dfff44750608e9eeafb6fa430a8f14757548bf66fe9d15774690046ead193
release/HEALTHCARE-INTEGRATION.md 44ecfe2c675a445dd8fa2f2be3306acf90b61e841b06443eb546a4806a012759
release/HEALTHCARE-V3-ACCEPTANCE.md a9a4e5b0127a52acaf75ae3bb4e80a4945d91d6b1a005139d823d7490c72f24d
release/SP-HUB-HOME.md 816a13be919ac41d97fefc7a20eabde91935f9a85feea4d4c3434bd5a4a2e6e1
release/verify-freeze.sh 096149f205e0023177eccd417f4ef2ed4caabbe6f61638f2b7ca3df02754c36d"
RELEASE_BAD=""
REL_FILES=$( { git ls-files -- release; git ls-files --others --exclude-standard -- release; } | sort -u | grep -v '^$')
[ "$REL_FILES" = "$(printf '%s\n' "$RELEASE_PINS" | cut -d' ' -f1)" ] || RELEASE_BAD="release/ holds other files than the recorded ones;"
while read -r REL_PATH REL_SHA256; do
  [ "$(sha256sum "$REL_PATH" 2>/dev/null | cut -d' ' -f1)" = "$REL_SHA256" ] || RELEASE_BAD="$RELEASE_BAD $REL_PATH differs from its recorded content;"
done <<EOF_REL
$RELEASE_PINS
EOF_REL

# Demonstration and institutional data files must never be tracked.
TRACKED_DATA=$(git ls-files -- src/lib/healthcare/demo/data | grep -v '/\.gitignore$')
STAGED_DATA=$(git diff --cached --name-only -- src/lib/healthcare/demo/data | grep -v '/\.gitignore$')

if [ -z "$OUTSIDE" ] && [ -z "$RELEASE_BAD" ] && [ -z "$TRACKED_DATA$STAGED_DATA" ]; then
  echo "protected zone identical to baseline $BASE; $(printf '%s\n' "$CHANGED" | grep -c .) changed path(s); no data file tracked$EXC_NOTE"
  exit 0
fi
[ -z "$OUTSIDE" ] || { echo "FAIL: protected paths differ from the baseline:"; printf '%s\n' "$OUTSIDE"; }
[ -z "$RELEASE_BAD" ] || { echo "FAIL: $RELEASE_BAD"; }
[ -z "$TRACKED_DATA$STAGED_DATA" ] || { echo "FAIL: data files are tracked or staged:"; printf '%s\n' $TRACKED_DATA $STAGED_DATA; }
exit 1
