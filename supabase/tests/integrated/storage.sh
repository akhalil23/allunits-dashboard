#!/bin/bash
# Real file-storage service for the report-file tests (the same open-source storage server the platform runs,
# pinned to a release), on two isolated databases: int_st_current (as deployed) and int_st_candidate (capabilities).
# The databases are copies of int_current / int_candidate made by setup.sh; here the simplified storage tables are
# replaced by the service's own schema and the project's report-file rules are put back on it unchanged.
# Each side gets its own sign-in service, data API and backend so grants can be changed through access-admin.
# Sourced by setup.sh (uses its P, CLEAN, AS, SECRET, gotrue, api, gw, W, T, ROOT). Never connects to production.
STORAGE_TAG=v1.104.2; S=/tmp/storage-svc
if [ ! -f $S/src/dist/start/server.js ] || [ "$(cat $S/tag 2>/dev/null)" != "$STORAGE_TAG" ]; then
  rm -rf $S; mkdir -p $S
  git clone -q --depth 1 --branch $STORAGE_TAG https://github.com/supabase/storage $S/src 2>/dev/null
  (cd $S/src && nix shell nixpkgs#nodejs_latest -c sh -c 'npm ci --no-audit --no-fund --engine-strict=false && npm run build') > $S/build.log 2>&1
  echo $STORAGE_TAG > $S/tag
fi
NODEBIN=$(nix shell nixpkgs#nodejs_latest -c sh -c 'command -v node')
echo "storage service $STORAGE_TAG commit $(cd $S/src && git rev-parse HEAD) node $($NODEBIN -v)" > $W/evidence/storage_service_version.txt
storage() { # db port
  rm -rf $W/files_$1; mkdir -p $W/files_$1
  (cd $S/src && $CLEAN NODE_ENV=production SERVER_HOST=127.0.0.1 SERVER_PORT=$2 SERVER_ADMIN_PORT=$(($2 + 10)) AUTH_JWT_SECRET="$SECRET" AUTH_JWT_ALGORITHM=HS256 \
    DATABASE_URL="postgresql://postgres@127.0.0.1:55532/$1" DB_INSTALL_ROLES=false DB_SUPER_USER=postgres STORAGE_BACKEND=file STORAGE_FILE_BACKEND_PATH=$W/files_$1 \
    TENANT_ID=isolated REGION=local GLOBAL_S3_BUCKET=isolated SERVER_ADMIN_API_KEYS=isolated-admin AUTH_ENCRYPTION_KEY=isolated-encryption-key PROMETHEUS_METRICS_ENABLED=false \
    setsid nohup $NODEBIN dist/start/server.js > $W/storage_$1.log 2>&1 < /dev/null &)
  for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$2/status)" = 200 ] && break; sleep 0.5; done
}
for d in int_st_current int_st_candidate; do
  # Keep the project's report-file rules and the list of stored names, then hand the schema to the real service.
  P -d $d <<'SQL'
CREATE TABLE public.zz_storage_rules AS SELECT policyname, permissive, cmd, roles::text[] AS roles, qual, with_check FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects';
CREATE TABLE public.zz_storage_names AS SELECT name FROM storage.objects WHERE bucket_id = 'reports';
REVOKE ALL ON public.zz_storage_rules, public.zz_storage_names FROM PUBLIC, anon, authenticated;
DROP SCHEMA storage CASCADE;
SQL
done
storage int_st_current 55676; storage int_st_candidate 55677
for d in int_st_current int_st_candidate; do
  P -d $d <<'SQL'
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA storage TO anon, authenticated, service_role;
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT * FROM public.zz_storage_rules LOOP
    EXECUTE format('CREATE POLICY %I ON storage.objects AS %s FOR %s TO %s%s%s', p.policyname, p.permissive, p.cmd,
      (SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ') FROM unnest(p.roles) r),
      CASE WHEN p.qual IS NOT NULL THEN ' USING (' || p.qual || ')' ELSE '' END,
      CASE WHEN p.with_check IS NOT NULL THEN ' WITH CHECK (' || p.with_check || ')' ELSE '' END);
  END LOOP;
END $$;
SQL
done
RULES='GOTRUE_PASSWORD_REQUIRED_CHARACTERS=abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789:!@#$%^&*()_+-=[]{};'"'"'|<>?,./`~'
{
gotrue int_st_current 55666 env; gotrue int_st_candidate 55667 env GOTRUE_PASSWORD_MIN_LENGTH=12 "$RULES"
api int_st_current 55646; api int_st_candidate 55647
GW_STORAGE=http://127.0.0.1:55676 gw st_current $ROOT/supabase/functions 55646 55666 55656
GW_STORAGE=http://127.0.0.1:55677 gw st_candidate $W/fn/full/supabase/functions 55647 55667 55657
} >/dev/null 2>&1 </dev/null
for port in 55646 55647; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)" = 200 ] && break; sleep 0.5; done; done
for port in 55666 55667 55656 55657; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
require_up "storage current" http://127.0.0.1:55676/status "storage candidate" http://127.0.0.1:55677/status "data API st_current" http://127.0.0.1:55646/ "data API st_candidate" http://127.0.0.1:55647/ \
  "sign-in st_current" http://127.0.0.1:55666/health "sign-in st_candidate" http://127.0.0.1:55667/health "backend st_current" http://127.0.0.1:55656/health "backend st_candidate" http://127.0.0.1:55657/health
