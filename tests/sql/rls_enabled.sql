-- Phase 0 acceptance check: lists tables in `public` without RLS.
-- Must return zero rows.
select c.relname as table_without_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relkind in ('r', 'p')
   and not c.relrowsecurity
 order by 1;
