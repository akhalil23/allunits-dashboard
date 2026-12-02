-- Structure fingerprint of the public schema (read-only). Run on production and on the isolated copy; the
-- eight lines must be identical. Only API roles are compared for permissions (local and hosted owner roles differ).
with pub as (select oid from pg_namespace where nspname = 'public'),
api(r) as (values ('anon'), ('authenticated'), ('service_role'), ('PUBLIC')),
x as (
  select 'tables_columns' cat, format('%s|%s|%s|%s|%s', c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, coalesce(pg_get_expr(d.adbin, d.adrelid), '')) line
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
   where c.relnamespace = (select oid from pub) and c.relkind = 'r'
  union all
  select 'constraints', format('%s|%s|%s', c.conrelid::regclass, c.conname, pg_get_constraintdef(c.oid))
    from pg_constraint c where c.connamespace = (select oid from pub) and c.conrelid <> 0
  union all
  select 'functions', format('%s(%s)|%s', p.proname, pg_get_function_identity_arguments(p.oid), md5(pg_get_functiondef(p.oid)))
    from pg_proc p where p.pronamespace = (select oid from pub) and p.prokind = 'f' and p.proname not like 'zz\_%'
  union all
  select 'function_grants', format('%s(%s)|%s', p.proname, pg_get_function_identity_arguments(p.oid),
           coalesce((select string_agg(g, ',' order by g collate "C") from (
              select distinct coalesce(r.rolname, 'PUBLIC') || ':' || e.privilege_type g
                from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) e left join pg_roles r on r.oid = e.grantee
               where coalesce(r.rolname, 'PUBLIC') in (select r from api)) s), ''))
    from pg_proc p where p.pronamespace = (select oid from pub) and p.prokind = 'f' and p.proname not like 'zz\_%'
  union all
  select 'policies', format('%s|%s|%s|%s|%s|%s|%s', schemaname, tablename, policyname, cmd, array_to_string(roles, ','), coalesce(qual, ''), coalesce(with_check, ''))
    from pg_policies where schemaname = 'public'
  union all
  select 'rls_enabled', format('%s|%s|%s', c.relname, c.relrowsecurity, c.relforcerowsecurity)
    from pg_class c where c.relnamespace = (select oid from pub) and c.relkind = 'r'
  union all
  select 'table_grants', format('%s|%s|%s', c.relname, a.r,
           coalesce((select string_agg(e.privilege_type, ',' order by e.privilege_type collate "C")
                       from aclexplode(c.relacl) e left join pg_roles r on r.oid = e.grantee where coalesce(r.rolname, 'PUBLIC') = a.r), ''))
    from pg_class c cross join (select r from api where r <> 'PUBLIC') a
   where c.relnamespace = (select oid from pub) and c.relkind = 'r'
  union all
  select 'triggers', format('%s|%s|%s', t.tgrelid::regclass, t.tgname, pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = (select oid from pub) and not t.tgisinternal
)
select cat || '|' || count(*) || '|' || md5(string_agg(line, E'\n' order by line collate "C")) from x group by cat order by cat;
