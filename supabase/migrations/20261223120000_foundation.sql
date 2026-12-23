-- PlotandPopcorn admin: Phase 0 foundation
-- PRD v1.1 sections 9.2–9.5, 9.10 (audit_log), 9.11 (updated_at + audit triggers), 10 (RLS).
-- Later phases add posts, movies, people, box office, etc. in their own migrations.

------------------------------------------------------------------------------
-- Extensions
------------------------------------------------------------------------------
create extension if not exists pg_trgm;
create extension if not exists pgcrypto;
-- pg_cron and pg_net are enabled in the Phase 1 migration (scheduling + revalidation).

------------------------------------------------------------------------------
-- Enums (all of them now, so later migrations only add tables)
------------------------------------------------------------------------------
create type public.user_role         as enum ('admin','editor');
create type public.content_status    as enum ('draft','scheduled','published','archived');
create type public.page_status       as enum ('draft','published');
create type public.title_kind        as enum ('film','series','documentary','short');
create type public.industry_type     as enum ('bollywood','telugu','tamil','malayalam','kannada','bengali','marathi','punjabi','hollywood','other');
create type public.release_status    as enum ('announced','upcoming','in_theatres','on_ott','released');
create type public.date_precision    as enum ('day','month','quarter','year','tba');
create type public.credit_role       as enum ('actor','director','producer','writer','music_director','cinematographer','editor','other');
create type public.bo_region         as enum ('india','overseas','worldwide');
create type public.bo_metric         as enum ('net','gross');
create type public.bo_kind           as enum ('estimate','makers_claim');
create type public.money_unit        as enum ('inr_crore','usd_million');
create type public.source_type       as enum ('official','independent_tracker','news_outlet','platform_announcement','chart','other_reputable');
create type public.media_origin      as enum ('own_made','licensed','press_kit','official_social');
create type public.schema_type       as enum ('NewsArticle','Article','Movie','TVSeries','ItemList','CollectionPage','WebPage');
create type public.availability_type as enum ('subscription','rent','buy','free','theatre');
create type public.ott_release_type  as enum ('film_premiere','film_after_theatres','new_series','new_season','documentary','special');
create type public.chart_name        as enum ('youtube_india','spotify_india','billboard_india');
create type public.review_sentiment  as enum ('positive','mixed','negative');
create type public.edition_type      as enum ('ott_week','songs_week','releases_month');
create type public.certificate_type  as enum ('U','UA','UA7','UA13','UA16','A','S','not_certified');

------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

------------------------------------------------------------------------------
-- Profiles and role helpers
-- A user without a profile row has no access. Profiles are created only by an
-- admin (invite flow) or by the one-time bootstrap script; there is deliberately
-- no trigger that creates a profile for every new auth user.
------------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 80),
  role          public.user_role not null default 'editor',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active and role = 'admin');
$$;

-- An admin cannot demote, deactivate or remove the last active admin (PRD 8.21).
create or replace function public.protect_last_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active) then
    if not exists (select 1 from profiles
                    where role = 'admin' and is_active and id <> old.id) then
      raise exception 'LAST_ADMIN: you cannot demote or deactivate the last active admin';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_profiles_last_admin before update or delete on public.profiles
  for each row execute function public.protect_last_admin();

-- Admin-only user list with email and last sign-in (reads auth.users without the service role).
create or replace function public.admin_list_users()
returns table (id uuid, email text, display_name text, role public.user_role, is_active boolean,
               last_sign_in_at timestamptz, invited_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'FORBIDDEN: admin only';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.is_active,
           u.last_sign_in_at, u.invited_at, p.created_at
      from profiles p
      join auth.users u on u.id = p.id
     order by p.is_active desc, p.role, p.display_name;
end $$;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

------------------------------------------------------------------------------
-- Settings, categories, platforms (PRD 9.4)
------------------------------------------------------------------------------
create table public.site_settings (
  id            boolean primary key default true check (id),  -- single row
  site_name     text not null default 'PlotandPopcorn',
  tagline       text,
  site_url      text,
  default_author_name text not null default 'PlotandPopcorn Desk',
  default_ai_note text not null default 'Written with AI help, checked by PlotandPopcorn',
  enabled_languages text[] not null default array['en'],
  embed_allowlist text[] not null default array['youtube.com','youtu.be','instagram.com','x.com','twitter.com','open.spotify.com'],
  require_cover_or_embed boolean not null default true,
  takedown_email text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id)
);

create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description   text,
  requires_movie boolean not null default false,
  min_words     int not null default 250 check (min_words between 0 and 5000),
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);

create table public.platforms (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  website_domain text,
  logo_media_id uuid,  -- fk added after media
  sort_order    int not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);

------------------------------------------------------------------------------
-- Media (files in Sanity, metadata here) and sources (PRD 9.5, 11)
------------------------------------------------------------------------------
create table public.media (
  id            uuid primary key default gen_random_uuid(),
  sanity_asset_id text not null unique,         -- e.g. image-<hash>-1600x900-webp
  sanity_url    text not null check (sanity_url ~ '^https://cdn\.sanity\.io/'),
  file_name     text not null,
  mime_type     text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  width         int not null check (width > 0),
  height        int not null check (height > 0),
  bytes         int not null check (bytes between 1 and 5242880),
  alt_text      text not null check (char_length(alt_text) between 10 and 125),
  caption       text check (char_length(caption) <= 200),
  origin        public.media_origin not null,
  ai_generated  boolean not null default false,
  depicts_real_person boolean not null default false,
  credit        text check (char_length(credit) <= 120),
  license_note  text check (char_length(license_note) <= 300),
  license_url   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint no_ai_real_people check (not (ai_generated and depicts_real_person)),
  constraint credit_required check (origin not in ('licensed','press_kit') or credit is not null),
  constraint license_required check (origin <> 'licensed' or license_note is not null)
);
alter table public.platforms
  add constraint platforms_logo_fk foreign key (logo_media_id) references public.media(id) on delete set null;

create table public.sources (
  id            uuid primary key default gen_random_uuid(),
  url           text not null unique check (url ~ '^https://'),
  publisher     text not null check (char_length(publisher) between 2 and 80),
  page_title    text,
  source_type   public.source_type not null,
  notes         text,
  archived_url  text,
  last_checked_at timestamptz,
  last_status   int,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);
create index sources_publisher_trgm on public.sources using gin (publisher gin_trgm_ops);

------------------------------------------------------------------------------
-- Audit log (PRD 9.10, 10.2, 13)
------------------------------------------------------------------------------
create table public.audit_log (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  actor_id      uuid,                            -- auth.uid(), null for system/cron
  actor_kind    text not null default 'user' check (actor_kind in ('user','api_key','system')),
  api_key_id    uuid,
  action        text not null,
  entity_type   text not null,
  entity_id     uuid,
  summary       text,
  diff          jsonb
);
create index audit_entity_idx on public.audit_log (entity_type, entity_id, at desc);
create index audit_at_idx on public.audit_log (at desc);

-- Generic audit trigger: stores only changed columns on update
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_diff jsonb;
  v_id uuid;
begin
  if tg_op = 'INSERT' then
    v_id := new.id;
    v_diff := jsonb_build_object('new', to_jsonb(new) - 'body_md');
  elsif tg_op = 'UPDATE' then
    v_id := new.id;
    select jsonb_object_agg(o.key, jsonb_build_object('old', o.value, 'new', n.value))
      into v_diff
      from jsonb_each(to_jsonb(old)) o
      join jsonb_each(to_jsonb(new)) n using (key)
     where o.value is distinct from n.value
       and o.key not in ('updated_at','updated_by');
    if v_diff is null then return new; end if;
    if v_diff ? 'body_md' then
      v_diff := jsonb_set(v_diff, '{body_md}', '"(changed, see post_revisions)"');
    end if;
  else
    v_id := old.id;
    v_diff := jsonb_build_object('old', to_jsonb(old) - 'body_md');
  end if;

  insert into audit_log (actor_id, actor_kind, action, entity_type, entity_id, diff)
  values (auth.uid(),
          case when auth.uid() is null then 'system' else 'user' end,
          lower(tg_op), tg_table_name, v_id, v_diff);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- App-level events from server actions (publish, role_changed, user_invited, ...)
create or replace function public.log_event(p_action text, p_entity_type text, p_entity_id uuid, p_summary text)
returns void language sql security definer set search_path = public as $$
  insert into audit_log (actor_id, actor_kind, action, entity_type, entity_id, summary)
  select auth.uid(), 'user', p_action, p_entity_type, p_entity_id, p_summary
  where is_staff();
$$;
revoke execute on function public.log_event(text, text, uuid, text) from public, anon;
grant execute on function public.log_event(text, text, uuid, text) to authenticated;

-- Failed sign-ins have no session, so the login action records them with the
-- service role. Only the service role can call this.
create or replace function public.log_failed_sign_in(p_masked_email text)
returns void language sql security definer set search_path = public as $$
  insert into audit_log (actor_kind, action, entity_type, summary)
  values ('system', 'auth.sign_in_failed', 'auth', 'Failed sign-in for ' || left(p_masked_email, 120));
$$;
revoke execute on function public.log_failed_sign_in(text) from public, anon, authenticated;
grant execute on function public.log_failed_sign_in(text) to service_role;

------------------------------------------------------------------------------
-- Triggers
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','categories','platforms','media','sources'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                    for each row execute function public.set_updated_at()', t);
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;
-- site_settings has a boolean id: it gets updated_at here and an app-level
-- log_event('settings_saved', ...) instead of the row audit trigger.
create trigger trg_site_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

------------------------------------------------------------------------------
-- Row Level Security (PRD 10)
------------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.site_settings enable row level security;
alter table public.categories    enable row level security;
alter table public.platforms     enable row level security;
alter table public.media         enable row level security;
alter table public.sources       enable row level security;
alter table public.audit_log     enable row level security;

-- profiles: everyone can read their own row (so the app can tell a deactivated
-- user why they were signed out); staff can read all rows (display names are
-- needed for the audit log and author lists); only admins write.
create policy profiles_self_read    on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_admin_insert on public.profiles for insert to authenticated
  with check (public.is_admin());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- site_settings: public read (takedown email and site name show on public pages); admin update
create policy settings_public_read  on public.site_settings for select to anon, authenticated using (true);
create policy settings_admin_update on public.site_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- categories, platforms: public read; admin write
create policy categories_public_read on public.categories for select to anon, authenticated using (true);
create policy categories_admin_insert on public.categories for insert to authenticated with check (public.is_admin());
create policy categories_admin_update on public.categories for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy categories_admin_delete on public.categories for delete to authenticated using (public.is_admin());

create policy platforms_public_read on public.platforms for select to anon, authenticated using (true);
create policy platforms_admin_insert on public.platforms for insert to authenticated with check (public.is_admin());
create policy platforms_admin_update on public.platforms for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy platforms_admin_delete on public.platforms for delete to authenticated using (public.is_admin());

-- media, sources: public read (public pages need image URLs and source lists); staff write; admin delete
create policy media_public_read  on public.media for select to anon, authenticated using (true);
create policy media_staff_insert on public.media for insert to authenticated with check (public.is_staff());
create policy media_staff_update on public.media for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy media_admin_delete on public.media for delete to authenticated using (public.is_admin());

create policy sources_public_read  on public.sources for select to anon, authenticated using (true);
create policy sources_staff_insert on public.sources for insert to authenticated with check (public.is_staff());
create policy sources_staff_update on public.sources for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy sources_admin_delete on public.sources for delete to authenticated using (public.is_admin());

-- audit_log: staff read only. No insert/update/delete policies: only the
-- security-definer functions above can write it, and nobody can edit it.
create policy audit_staff_read on public.audit_log for select to authenticated using (public.is_staff());
