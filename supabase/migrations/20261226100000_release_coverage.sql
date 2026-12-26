-- =============================================================================
-- Phase 2: release coverage (admin PRD 8.7-8.11, 9.8, editions in 9.9;
-- public PRD 7.2, 22: N1, N3, N4, N6, S3, S7).
--
-- Box office figures, reviews, OTT releases, weekly/monthly editions, their
-- triggers and RLS, the scheduled-publish job for editions, a daily 00:01 IST
-- rollover, and the published-only views the public site reads.
-- =============================================================================

------------------------------------------------------------------------------
-- 1. Tables (PRD 9.8)
------------------------------------------------------------------------------
create table public.box_office_entries (
  id            uuid primary key default gen_random_uuid(),
  movie_id      uuid not null references public.movies(id) on delete cascade,
  date          date not null,
  day_number    int not null check (day_number between 0 and 999),
  region        public.bo_region not null,
  metric        public.bo_metric not null,
  language_version text not null default 'all'
                check (language_version in ('all','hindi','telugu','tamil','malayalam','kannada','other')),
  amount        numeric(12,2) not null check (amount >= 0),
  unit          public.money_unit not null default 'inr_crore',
  kind          public.bo_kind not null,
  is_cumulative boolean not null default false,
  source_id     uuid not null references public.sources(id) on delete restrict,
  note          text check (char_length(note) <= 200),
  is_live       boolean not null default false,
  went_live_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint box_office_unique unique (movie_id, date, region, metric, language_version, kind, source_id, is_cumulative)
);
create index box_office_movie_idx on public.box_office_entries (movie_id, date);

create table public.reviews (
  id            uuid primary key default gen_random_uuid(),
  movie_id      uuid not null references public.movies(id) on delete cascade,
  outlet        text not null check (char_length(outlet) between 2 and 80),
  critic_name   text check (char_length(critic_name) <= 80),
  url           text not null check (url ~ '^https://' and char_length(url) <= 2000),
  published_on  date,
  rating_value  numeric(5,2) check (rating_value >= 0),
  rating_scale  int check (rating_scale in (5,10,100)),
  sentiment     public.review_sentiment not null,
  verdict_line  text not null check (char_length(verdict_line) between 20 and 200),
  quote         text check (char_length(quote) <= 300),
  position      int not null default 0,
  is_live       boolean not null default false,
  went_live_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint reviews_movie_url_unique unique (movie_id, url),
  constraint score_within_scale check (rating_value is null or (rating_scale is not null and rating_value <= rating_scale)),
  constraint quote_short check (quote is null or array_length(regexp_split_to_array(trim(quote), '\s+'), 1) <= 25),
  constraint quote_not_summary check (quote is null or lower(trim(quote)) <> lower(trim(verdict_line)))
);
create index reviews_movie_idx on public.reviews (movie_id, position);

create table public.ott_releases (
  id            uuid primary key default gen_random_uuid(),
  movie_id      uuid not null references public.movies(id) on delete cascade,
  platform_id   uuid not null references public.platforms(id) on delete restrict,
  release_date  date,
  date_precision public.date_precision not null default 'day',
  release_type  public.ott_release_type not null,
  season_number int check (season_number between 1 and 99),
  languages     text[] not null check (array_length(languages, 1) between 1 and 20),
  confirmed     boolean not null default false,
  source_id     uuid references public.sources(id) on delete restrict,
  note          text check (char_length(note) <= 200),
  is_live       boolean not null default false,
  went_live_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint confirmed_needs_source check (not confirmed or source_id is not null),
  constraint season_needed check (release_type <> 'new_season' or season_number is not null),
  constraint day_needs_date check (date_precision <> 'day' or release_date is not null),
  constraint ott_precision_allowed check (date_precision in ('day','month','tba'))
);
create index ott_releases_date_idx on public.ott_releases (release_date);
create index ott_releases_movie_idx on public.ott_releases (movie_id);

-- Editions (PRD 9.9). Public routes come from period_start (public PRD 7.2);
-- the slug is fixed by type and period (N1) and only used as an id / cache tag.
create table public.editions (
  id            uuid primary key default gen_random_uuid(),
  edition_type  public.edition_type not null,
  period_start  date not null,
  title         text not null check (char_length(title) between 10 and 120),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  intro_md      text check (char_length(intro_md) <= 1200),
  status        public.content_status not null default 'draft',
  publish_at    timestamptz,
  published_at  timestamptz,
  seo_title     text check (char_length(seo_title) <= 60),
  meta_description text check (char_length(meta_description) <= 160),
  og_image_id   uuid references public.media(id) on delete set null,
  canonical_url text check (canonical_url ~ '^https://'),
  schema_type   public.schema_type not null default 'ItemList',
  noindex       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint editions_period_unique unique (edition_type, period_start),
  constraint edition_period_valid check (
       (edition_type = 'ott_week'       and extract(isodow from period_start) = 5)
    or (edition_type = 'songs_week'     and extract(isodow from period_start) = 1)
    or (edition_type = 'releases_month' and extract(day from period_start) = 1))
);

-- Optional "top picks". song_id gets its foreign key with the songs table (Phase 3).
create table public.edition_items (
  id             uuid primary key default gen_random_uuid(),
  edition_id     uuid not null references public.editions(id) on delete cascade,
  ott_release_id uuid references public.ott_releases(id) on delete cascade,
  song_id        uuid,
  movie_id       uuid references public.movies(id) on delete cascade,
  position       int not null default 0,
  note           text check (char_length(note) <= 280),
  constraint one_target check (num_nonnulls(ott_release_id, song_id, movie_id) = 1)
);
create index edition_items_edition_idx on public.edition_items (edition_id, position);

------------------------------------------------------------------------------
-- 2. Path helpers (keep in step with lib/site/paths.ts on the public site)
------------------------------------------------------------------------------
create or replace function public.edition_slug(p_type public.edition_type, p_start date) returns text
language sql immutable as $$
  select case p_type
           when 'ott_week'       then 'ott-week-' || to_char(p_start, 'YYYY-MM-DD')
           when 'songs_week'     then 'songs-week-' || to_char(p_start, 'YYYY-MM-DD')
           when 'releases_month' then 'releases-' || lower(to_char(p_start, 'FMMonth')) || '-' || to_char(p_start, 'YYYY')
         end;
$$;

create or replace function public.edition_path(p_type public.edition_type, p_start date) returns text
language sql immutable as $$
  select case p_type
           when 'ott_week'       then '/ott/week/' || to_char(p_start, 'YYYY-MM-DD')
           when 'songs_week'     then '/songs/week/' || to_char(p_start, 'YYYY-MM-DD')
           when 'releases_month' then '/releases/' || lower(to_char(p_start, 'FMMonth')) || '-' || to_char(p_start, 'YYYY')
         end;
$$;

-- The slug always follows type and period (N1), whatever the client sends.
create or replace function public.set_edition_slug() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status in ('published','scheduled')
     and (new.edition_type is distinct from old.edition_type or new.period_start is distinct from old.period_start) then
    raise exception 'EDITION_LOCKED: unpublish the edition before changing its week or month';
  end if;
  new.slug := public.edition_slug(new.edition_type, new.period_start);
  return new;
end $$;
create trigger trg_editions_slug before insert or update on public.editions
  for each row execute function public.set_edition_slug();

------------------------------------------------------------------------------
-- 3. Rules the database enforces (the app checks first; these are the net)
------------------------------------------------------------------------------
-- Box office: makers' claims need an official source; estimates need an
-- independent tracker or a news outlet (PRD 8.8). Previews may be dated the day
-- before release.
create or replace function public.check_box_office() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_type public.source_type;
  v_release date;
begin
  select source_type into v_type from sources where id = new.source_id;
  if new.kind = 'makers_claim' and v_type is distinct from 'official' then
    raise exception 'BO_SOURCE: a makers'' claim needs an Official source';
  end if;
  if new.kind = 'estimate' and v_type not in ('independent_tracker','news_outlet') then
    raise exception 'BO_SOURCE: an estimate needs an Independent tracker or News outlet source';
  end if;
  select release_date_india into v_release from movies where id = new.movie_id;
  if v_release is not null and new.date < v_release - 1 then
    raise exception 'BO_DATE: the date is more than one day before the release date';
  end if;
  return new;
end $$;
create trigger trg_box_office_check before insert or update of kind, source_id, date, movie_id on public.box_office_entries
  for each row execute function public.check_box_office();

-- OTT: "confirmed" needs a Platform announcement or Official source (PRD 8.10).
create or replace function public.check_ott_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type public.source_type;
begin
  if new.confirmed then
    select source_type into v_type from sources where id = new.source_id;
    if v_type not in ('platform_announcement','official') then
      raise exception 'OTT_SOURCE: a confirmed release needs a Platform announcement or Official source';
    end if;
  end if;
  return new;
end $$;
create trigger trg_ott_releases_check before insert or update of confirmed, source_id on public.ott_releases
  for each row execute function public.check_ott_release();

-- Editions: an intro of 80+ characters to schedule or publish (H9); stamps published_at.
create or replace function public.enforce_edition_publish() returns trigger
language plpgsql as $$
begin
  if new.status in ('scheduled','published') then
    if coalesce(char_length(trim(new.intro_md)), 0) < 80 then
      raise exception 'PUBLISH_BLOCKED: write an intro of at least 80 characters';
    end if;
    if new.status = 'scheduled' and new.publish_at is null then
      raise exception 'PUBLISH_BLOCKED: choose a publish time';
    end if;
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger trg_editions_publish before insert or update on public.editions
  for each row execute function public.enforce_edition_publish();

------------------------------------------------------------------------------
-- 4. Shared triggers: created_by, updated_at, went_live_at, audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['box_office_entries','reviews','ott_releases','editions'] loop
    execute format('create trigger trg_%1$s_created_by before insert on public.%1$I
                    for each row execute function public.set_created_by()', t);
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                    for each row execute function public.set_updated_at()', t);
  end loop;
  foreach t in array array['box_office_entries','reviews','ott_releases'] loop
    execute format('create trigger trg_%1$s_live before insert or update on public.%1$I
                    for each row execute function public.set_went_live()', t);
  end loop;
  foreach t in array array['box_office_entries','reviews','ott_releases','editions','edition_items'] loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- "Updated" times on the public tracker and roundup (PRD 9.11; public PRD S3)
create or replace function public.touch_tracker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update movies set tracker_updated_at = now() where id = old.movie_id;
  else
    update movies set tracker_updated_at = now() where id = new.movie_id;
  end if;
  return null;
end $$;
create trigger trg_bo_touch_ins after insert on public.box_office_entries
  for each row when (new.is_live) execute function public.touch_tracker();
create trigger trg_bo_touch_upd after update on public.box_office_entries
  for each row when (new.is_live or old.is_live) execute function public.touch_tracker();
create trigger trg_bo_touch_del after delete on public.box_office_entries
  for each row when (old.is_live) execute function public.touch_tracker();

create or replace function public.touch_roundup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update movies set roundup_updated_at = now() where id = old.movie_id;
  else
    update movies set roundup_updated_at = now() where id = new.movie_id;
  end if;
  return null;
end $$;
create trigger trg_reviews_touch_ins after insert on public.reviews
  for each row when (new.is_live) execute function public.touch_roundup();
create trigger trg_reviews_touch_upd after update on public.reviews
  for each row when (new.is_live or old.is_live) execute function public.touch_roundup();
create trigger trg_reviews_touch_del after delete on public.reviews
  for each row when (old.is_live) execute function public.touch_roundup();

------------------------------------------------------------------------------
-- 5. Movie slug change also moves the tracker and roundup (public PRD N6)
------------------------------------------------------------------------------
create or replace function public.redirect_movie_pages() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text;
begin
  if old.slug is distinct from new.slug and old.status = 'published' then
    foreach p in array array['/box-office/','/reviews/'] loop
      if (p = '/box-office/' and old.tracker_status = 'published') or (p = '/reviews/' and old.roundup_status = 'published') then
        delete from redirects where from_path = p || new.slug;
        insert into redirects (from_path, to_path, code, created_by)
        values (p || old.slug, p || new.slug, 301, auth.uid())
        on conflict (from_path) do update set to_path = excluded.to_path, code = 301;
        update redirects set to_path = p || new.slug where to_path = p || old.slug and from_path <> p || new.slug;
      end if;
    end loop;
  end if;
  return new;
end $$;
create trigger trg_movies_redirect_pages before update of slug on public.movies
  for each row execute function public.redirect_movie_pages();

------------------------------------------------------------------------------
-- 6. Row Level Security (PRD 10.1, patterns A and B)
------------------------------------------------------------------------------
alter table public.box_office_entries enable row level security;
alter table public.reviews            enable row level security;
alter table public.ott_releases       enable row level security;
alter table public.editions           enable row level security;
alter table public.edition_items      enable row level security;

create policy bo_public_read on public.box_office_entries for select to anon, authenticated
  using (is_live and exists (select 1 from public.movies m
                              where m.id = movie_id and m.status = 'published' and m.tracker_status = 'published'));
create policy bo_staff_read   on public.box_office_entries for select to authenticated using (public.is_staff());
create policy bo_staff_insert on public.box_office_entries for insert to authenticated with check (public.is_staff());
create policy bo_staff_update on public.box_office_entries for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy bo_admin_delete on public.box_office_entries for delete to authenticated using (public.is_admin());

create policy reviews_public_read on public.reviews for select to anon, authenticated
  using (is_live and exists (select 1 from public.movies m
                              where m.id = movie_id and m.status = 'published' and m.roundup_status = 'published'));
create policy reviews_staff_read   on public.reviews for select to authenticated using (public.is_staff());
create policy reviews_staff_insert on public.reviews for insert to authenticated with check (public.is_staff());
create policy reviews_staff_update on public.reviews for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy reviews_admin_delete on public.reviews for delete to authenticated using (public.is_admin());

create policy ott_public_read on public.ott_releases for select to anon, authenticated
  using (is_live and exists (select 1 from public.movies m where m.id = movie_id and m.status = 'published'));
create policy ott_staff_read   on public.ott_releases for select to authenticated using (public.is_staff());
create policy ott_staff_insert on public.ott_releases for insert to authenticated with check (public.is_staff());
create policy ott_staff_update on public.ott_releases for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy ott_admin_delete on public.ott_releases for delete to authenticated using (public.is_admin());

create policy editions_public_read on public.editions for select to anon, authenticated
  using (status = 'published' and (published_at is null or published_at <= now()));
create policy editions_staff_read   on public.editions for select to authenticated using (public.is_staff());
create policy editions_staff_insert on public.editions for insert to authenticated with check (public.is_staff());
create policy editions_staff_update on public.editions for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy editions_admin_delete on public.editions for delete to authenticated using (public.is_admin());

create policy ed_items_staff_all on public.edition_items for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Anon never reads base tables (site read layer); staff go through RLS.
revoke all on public.box_office_entries, public.reviews, public.ott_releases, public.editions, public.edition_items from anon;
grant select, insert, update, delete on public.box_office_entries, public.reviews, public.ott_releases,
      public.editions, public.edition_items to authenticated;

-- Sources used by the new tables count as "used" in the library.
create or replace view public.source_library with (security_invoker = true) as
select s.*,
       lower(substring(s.url from '^https://([^/:?#]+)')) as domain,
       (select count(*) from public.post_sources ps where ps.source_id = s.id)
     + (select count(*) from public.movie_sources ms where ms.source_id = s.id)
     + (select count(*) from public.availability a where a.source_id = s.id)
     + (select count(*) from public.box_office_entries b where b.source_id = s.id)
     + (select count(*) from public.ott_releases o where o.source_id = s.id) as used_by,
       exists (select 1 from public.post_sources ps join public.posts p on p.id = ps.post_id
                where ps.source_id = s.id and p.status = 'published') as used_by_published
  from public.sources s;

------------------------------------------------------------------------------
-- 7. Scheduled publishing: editions too (PRD 12.5, public PRD N3) and a daily
--    00:01 IST rollover for week/month pages (N4)
------------------------------------------------------------------------------
create or replace function public.publish_due() returns void
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  v_paths  jsonb := '[]'::jsonb;
begin
  for r in
    select id, slug from posts
     where status = 'scheduled' and publish_at <= now()
     order by publish_at
     for update skip locked
  loop
    begin
      update posts
         set status = 'published', published_at = coalesce(published_at, publish_at)
       where id = r.id;
      v_paths := v_paths || to_jsonb(public_path('posts', r.slug));
    exception when others then
      insert into audit_log (actor_kind, action, entity_type, entity_id, summary)
      select 'system', 'publish_failed', 'posts', r.id, sqlerrm
       where not exists (select 1 from audit_log
                          where entity_id = r.id and action = 'publish_failed'
                            and at > now() - interval '1 day');
    end;
  end loop;

  for r in
    select id, edition_type, period_start from editions
     where status = 'scheduled' and publish_at <= now()
     order by publish_at
     for update skip locked
  loop
    begin
      update editions
         set status = 'published', published_at = coalesce(published_at, publish_at)
       where id = r.id;
      v_paths := v_paths || to_jsonb(edition_path(r.edition_type, r.period_start));
      v_paths := v_paths || case r.edition_type
                              when 'ott_week' then '["/ott/this-week"]'::jsonb
                              when 'releases_month' then '["/releases"]'::jsonb
                              else '[]'::jsonb end;
    exception when others then
      insert into audit_log (actor_kind, action, entity_type, entity_id, summary)
      select 'system', 'publish_failed', 'editions', r.id, sqlerrm
       where not exists (select 1 from audit_log
                          where entity_id = r.id and action = 'publish_failed'
                            and at > now() - interval '1 day');
    end;
  end loop;

  if jsonb_array_length(v_paths) > 0 then
    insert into audit_log (actor_kind, action, entity_type, summary)
    values ('system', 'publish', 'scheduled', 'Scheduled publish: ' || (select string_agg(p, ', ') from jsonb_array_elements_text(v_paths) p));
    insert into revalidate_queue (paths)
    values (v_paths || '["/","/sitemap.xml","/news-sitemap.xml","/ig"]'::jsonb);
  end if;

  perform public.process_revalidate_queue();
end $$;
revoke execute on function public.publish_due() from public, anon, authenticated;

-- Pages that depend on the date (this week's OTT list, home sections) switch at
-- 00:01 IST = 18:31 UTC.
create or replace function public.daily_rollover() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into revalidate_queue (paths) values ('["/","/ott/this-week","/releases","/ig"]'::jsonb);
  perform public.process_revalidate_queue();
end $$;
revoke execute on function public.daily_rollover() from public, anon, authenticated;
select cron.schedule('daily-rollover', '31 18 * * *', $$select public.daily_rollover()$$);

------------------------------------------------------------------------------
-- 8. Public read layer (public PRD Appendix A, parts 5 and 6)
------------------------------------------------------------------------------
create view site.box_office with (security_barrier = true) as
select b.id, b.movie_id, b.date, b.day_number, b.region, b.metric, b.language_version,
       b.amount, b.unit, b.kind, b.is_cumulative, b.note, b.went_live_at, b.updated_at,
       s.id as source_id, s.url as source_url, s.publisher as source_publisher, s.source_type
  from public.box_office_entries b
  join public.movies m on m.id = b.movie_id and m.status = 'published' and m.tracker_status = 'published'
  join public.sources s on s.id = b.source_id
 where b.is_live;

create view site.reviews with (security_barrier = true) as
select r.id, r.movie_id, r.outlet, r.critic_name, r.url, r.published_on, r.rating_value, r.rating_scale,
       r.sentiment, r.verdict_line, r.quote, r.position
  from public.reviews r
  join public.movies m on m.id = r.movie_id and m.status = 'published' and m.roundup_status = 'published'
 where r.is_live;

create view site.ott_releases with (security_barrier = true) as
select o.id, o.movie_id, m.slug as movie_slug, m.title as movie_title, m.kind, m.year, m.industry,
       site.media_json(m.poster_media_id) as poster,
       pl.name as platform_name, pl.slug as platform_slug,
       o.release_date, o.date_precision, o.release_type, o.season_number, o.languages, o.confirmed, o.note,
       s.url as source_url, s.publisher as source_publisher
  from public.ott_releases o
  join public.movies m on m.id = o.movie_id and m.status = 'published'
  join public.platforms pl on pl.id = o.platform_id
  left join public.sources s on s.id = o.source_id
 where o.is_live;

create view site.editions with (security_barrier = true) as
select e.id, e.edition_type, e.period_start, e.title, e.slug, e.intro_md, e.published_at, e.updated_at,
       e.seo_title, e.meta_description, e.canonical_url, e.noindex,
       site.media_json(e.og_image_id) as og_image
  from public.editions e
 where e.status = 'published' and (e.published_at is null or e.published_at <= now());

create view site.edition_items with (security_barrier = true) as
select ei.edition_id, ei.ott_release_id, ei.song_id, ei.movie_id, ei.position, ei.note
  from public.edition_items ei
  join public.editions e on e.id = ei.edition_id
 where e.status = 'published' and (e.published_at is null or e.published_at <= now());

grant select on site.box_office, site.reviews, site.ott_releases, site.editions, site.edition_items
  to anon, authenticated, service_role;
