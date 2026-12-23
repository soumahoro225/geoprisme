-- GéoPrisme : audit de sécurité de la base (lecture seule, ne modifie rien)
-- 1) tables exposées par l'API sans RLS
select 'SANS RLS' as alerte, n.nspname as schema, c.relname as table_
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname = 'public' and not c.relrowsecurity;

-- 2) droits accordés au rôle anonyme
select 'DROIT ANON' as alerte, table_name, string_agg(privilege_type, ', ') as droits
from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' group by table_name;

-- 3) politiques trop larges (true) ou ouvertes à anon / public
select 'POLITIQUE' as alerte, tablename, policyname, cmd, roles::text, qual, with_check
from pg_policies where schemaname = 'public'
  and (qual = 'true' or with_check = 'true' or 'anon' = any(roles) or 'public' = any(roles))
order by tablename;

-- 4) fonctions SECURITY DEFINER exécutables par anon, ou sans search_path fixé
select 'FONCTION' as alerte, p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_peut,
       coalesce(array_to_string(p.proconfig, ','), 'search_path NON FIXÉ') as config
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and (has_function_privilege('anon', p.oid, 'execute') or p.proconfig is null);

-- 5) stockage : seaux publics et politiques
select 'SEAU' as alerte, id, public, file_size_limit, allowed_mime_types from storage.buckets;
select 'POLITIQUE STOCKAGE' as alerte, policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname = 'storage';
