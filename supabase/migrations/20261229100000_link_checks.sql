-- Phase 3, pass B: the daily source link checker (admin PRD 8.10) and the
-- weekly Sanity orphan-image check (admin PRD 11.5). Both run as Vercel cron
-- routes in the admin app with the service role; these functions are theirs.

------------------------------------------------------------------------------
-- 1. "Used by a published item": published posts and movies, the live rows of
--    published movies, and live chart rows.
------------------------------------------------------------------------------
create or replace function public.source_used_by_published(p_source uuid) returns boolean
language sql stable security invoker set search_path = public as $$
  select exists (select 1 from post_sources ps join posts p on p.id = ps.post_id
                  where ps.source_id = p_source and p.status = 'published')
      or exists (select 1 from movie_sources ms join movies m on m.id = ms.movie_id
                  where ms.source_id = p_source and m.status = 'published')
      or exists (select 1 from availability a join movies m on m.id = a.movie_id
                  where a.source_id = p_source and a.is_live and m.status = 'published')
      or exists (select 1 from box_office_entries b join movies m on m.id = b.movie_id
                  where b.source_id = p_source and b.is_live and m.status = 'published')
      or exists (select 1 from ott_releases o join movies m on m.id = o.movie_id
                  where o.source_id = p_source and o.is_live and m.status = 'published')
      or exists (select 1 from chart_entries c where c.source_id = p_source and c.is_live);
$$;

create or replace view public.source_library with (security_invoker = true) as
select s.*,
       lower(substring(s.url from '^https://([^/:?#]+)')) as domain,
       (select count(*) from public.post_sources ps where ps.source_id = s.id)
     + (select count(*) from public.movie_sources ms where ms.source_id = s.id)
     + (select count(*) from public.availability a where a.source_id = s.id)
     + (select count(*) from public.box_office_entries b where b.source_id = s.id)
     + (select count(*) from public.ott_releases o where o.source_id = s.id)
     + (select count(*) from public.chart_entries c where c.source_id = s.id) as used_by,
       public.source_used_by_published(s.id) as used_by_published
  from public.sources s;

------------------------------------------------------------------------------
-- 2. A link check is not an edit: it doesn't bump updated_at or write audit rows.
------------------------------------------------------------------------------
drop trigger if exists trg_sources_updated on public.sources;
drop trigger if exists trg_sources_audit on public.sources;

create trigger trg_sources_updated before update on public.sources
  for each row
  when ((to_jsonb(old) - array['last_checked_at','last_status','updated_at','updated_by'])
        is distinct from (to_jsonb(new) - array['last_checked_at','last_status','updated_at','updated_by']))
  execute function public.set_updated_at();

create trigger trg_sources_audit after insert or delete on public.sources
  for each row execute function public.audit_row();

create trigger trg_sources_audit_update after update on public.sources
  for each row
  when ((to_jsonb(old) - array['last_checked_at','last_status','updated_at','updated_by'])
        is distinct from (to_jsonb(new) - array['last_checked_at','last_status','updated_at','updated_by']))
  execute function public.audit_row();

------------------------------------------------------------------------------
-- 3. Link checker functions (service role only)
------------------------------------------------------------------------------
-- Sources used by published items, least recently checked first.
create or replace function public.sources_due_for_check(p_limit int default 500)
returns table (id uuid, url text)
language sql stable security definer set search_path = public as $$
  select s.id, s.url
    from sources s
   where (s.last_checked_at is null or s.last_checked_at < now() - interval '20 hours')
     and public.source_used_by_published(s.id)
   order by s.last_checked_at nulls first, s.id
   limit least(greatest(coalesce(p_limit, 500), 1), 2000);
$$;

-- p_results: [{ "id": uuid, "status": int }]. Status 0 means no response (timeout, DNS, TLS).
create or replace function public.record_link_checks(p_results jsonb, p_final boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n   int;
  v_bad int;
begin
  with r as (
    select (e->>'id')::uuid as id, least(greatest((e->>'status')::int, 0), 999) as status
      from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) e
  )
  update sources s set last_checked_at = now(), last_status = r.status
    from r where s.id = r.id;
  get diagnostics v_n = row_count;
  if p_final then
    select count(*) into v_bad
      from sources s
     where s.last_checked_at > now() - interval '1 hour'
       and (s.last_status < 200 or s.last_status > 299);
    insert into audit_log (actor_kind, action, entity_type, summary)
    values ('system', 'links.checked', 'sources',
            format('Daily link check finished: %s link(s) not OK among sources checked in the last hour.', v_bad));
  end if;
  return v_n;
end $$;

revoke execute on function public.sources_due_for_check(int) from public, anon, authenticated;
revoke execute on function public.record_link_checks(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.sources_due_for_check(int) to service_role;
grant execute on function public.record_link_checks(jsonb, boolean) to service_role;

------------------------------------------------------------------------------
-- 4. Sanity orphan images: assets in Sanity with no media row. Listed for
--    admins on the dashboard; never deleted automatically.
------------------------------------------------------------------------------
create table public.sanity_orphans (
  asset_id          text primary key check (asset_id ~ '^image-[A-Za-z0-9]+-\d+x\d+-[a-z]+$'),
  url               text not null check (url ~ '^https://cdn\.sanity\.io/'),
  original_filename text check (char_length(original_filename) <= 200),
  bytes             bigint,
  uploaded_at       timestamptz,
  found_at          timestamptz not null default now()
);

alter table public.sanity_orphans enable row level security;
create policy sanity_orphans_admin_read   on public.sanity_orphans for select to authenticated using (public.is_admin());
create policy sanity_orphans_admin_delete on public.sanity_orphans for delete to authenticated using (public.is_admin());
revoke all on public.sanity_orphans from anon;
grant select, delete on public.sanity_orphans to authenticated;

-- p_assets: every image asset in the dataset, [{ id, url, filename, size, uploaded_at }].
-- Replaces the list. Assets uploaded in the last day are skipped: an upload may
-- still be writing its media row.
create or replace function public.replace_sanity_orphans(p_assets jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  delete from sanity_orphans where true;
  insert into sanity_orphans (asset_id, url, original_filename, bytes, uploaded_at)
  select e->>'id', e->>'url', left(e->>'filename', 200), nullif(e->>'size', '')::bigint, nullif(e->>'uploaded_at', '')::timestamptz
    from jsonb_array_elements(coalesce(p_assets, '[]'::jsonb)) e
   where e->>'id' ~ '^image-[A-Za-z0-9]+-\d+x\d+-[a-z]+$'
     and e->>'url' ~ '^https://cdn\.sanity\.io/'
     and coalesce(nullif(e->>'uploaded_at', '')::timestamptz, now() - interval '2 days') < now() - interval '1 day'
     and not exists (select 1 from media m where m.sanity_asset_id = e->>'id')
  on conflict (asset_id) do nothing;
  get diagnostics v_n = row_count;
  insert into audit_log (actor_kind, action, entity_type, summary)
  values ('system', 'media.orphan_check', 'media',
          format('Weekly Sanity check: %s image(s) in Sanity with no media row, out of %s.', v_n, jsonb_array_length(coalesce(p_assets, '[]'::jsonb))));
  return v_n;
end $$;

revoke execute on function public.replace_sanity_orphans(jsonb) from public, anon, authenticated;
grant execute on function public.replace_sanity_orphans(jsonb) to service_role;
