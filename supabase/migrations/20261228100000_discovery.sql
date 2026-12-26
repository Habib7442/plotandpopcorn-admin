-- =============================================================================
-- Phase 3: discovery and trust (admin PRD 8.12-8.14, 9.9, 9.10; public PRD
-- 22.1 S5, S6 and Appendix A part 6-7).
--
-- Mood picks, songs and charts (with songs weekly editions), homepage slots,
-- their rules, triggers and RLS, and the published-only views the public site
-- reads.
-- =============================================================================

------------------------------------------------------------------------------
-- 1. Tables (PRD 9.9, 9.10; S5 tagline/sort_order, S6 album_title)
------------------------------------------------------------------------------
create table public.moods (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name             text not null check (char_length(name) between 2 and 60),
  tagline          text check (char_length(tagline) <= 120),
  sort_order       int not null default 0,
  intro_md         text check (char_length(intro_md) <= 1000),
  status           public.content_status not null default 'draft',
  published_at     timestamptz,
  seo_title        text check (char_length(seo_title) <= 60),
  meta_description text check (char_length(meta_description) <= 160),
  og_image_id      uuid references public.media(id) on delete set null,
  canonical_url    text check (canonical_url ~ '^https://'),
  schema_type      public.schema_type not null default 'ItemList',
  noindex          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id)
);

create table public.mood_items (
  id            uuid primary key default gen_random_uuid(),
  mood_id       uuid not null references public.moods(id) on delete cascade,
  movie_id      uuid not null references public.movies(id) on delete cascade,
  blurb         text not null check (char_length(blurb) between 40 and 280),
  position      int not null default 0,
  is_sponsored  boolean not null default false,
  sponsor_name  text check (char_length(sponsor_name) <= 80),
  is_live       boolean not null default false,
  went_live_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  unique (mood_id, movie_id),
  constraint sponsor_named check (not is_sponsored or coalesce(char_length(trim(sponsor_name)), 0) >= 2)
);
create index mood_items_mood_idx on public.mood_items (mood_id, position);
create index mood_items_movie_idx on public.mood_items (movie_id);

create table public.post_moods (
  id       uuid primary key default gen_random_uuid(),
  post_id  uuid not null references public.posts(id) on delete cascade,
  mood_id  uuid not null references public.moods(id) on delete cascade,
  unique (post_id, mood_id)
);
create index post_moods_mood_idx on public.post_moods (mood_id);

create table public.songs (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title            text not null check (char_length(title) between 1 and 150),
  movie_id         uuid references public.movies(id) on delete set null,
  album_title      text check (char_length(album_title) <= 150),
  singers          text[] not null default '{}',
  composer         text check (char_length(composer) <= 120),
  lyricist         text check (char_length(lyricist) <= 120),
  language         text not null check (char_length(language) between 2 and 40),
  youtube_url      text check (youtube_url is null or youtube_url ~ '^https://(www\.|m\.|music\.)?(youtube\.com|youtu\.be)/'),
  youtube_video_id text check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  spotify_url      text check (spotify_url is null or spotify_url ~ '^https://open\.spotify\.com/'),
  about_md         text check (char_length(about_md) <= 500),
  -- Intentionally no lyrics column (PRD 8.13).
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id)
);
create index songs_movie_idx on public.songs (movie_id);

create table public.chart_entries (
  id                uuid primary key default gen_random_uuid(),
  chart             public.chart_name not null,
  week_start        date not null check (extract(isodow from week_start) = 1),
  position          int not null check (position between 1 and 100),
  previous_position int check (previous_position between 1 and 100),
  song_id           uuid not null references public.songs(id) on delete cascade,
  source_id         uuid not null references public.sources(id) on delete restrict,
  is_live           boolean not null default false,
  went_live_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles(id),
  updated_by        uuid references public.profiles(id),
  unique (chart, week_start, position)
);
create index chart_entries_week_idx on public.chart_entries (week_start, chart, position);
create index chart_entries_song_idx on public.chart_entries (song_id);

-- Edition picks can now point at songs.
alter table public.edition_items
  add constraint edition_items_song_fk foreign key (song_id) references public.songs(id) on delete cascade;

create table public.homepage_slots (
  id             uuid primary key default gen_random_uuid(),
  slot           text not null check (slot in ('top_story','secondary','mood_of_day','ig_pinned','releasing_override')),
  post_id        uuid references public.posts(id) on delete cascade,
  mood_id        uuid references public.moods(id) on delete cascade,
  movie_id       uuid references public.movies(id) on delete cascade,
  override_title text check (char_length(override_title) <= 80),
  position       int not null default 0,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references public.profiles(id),
  constraint one_target check (num_nonnulls(post_id, mood_id, movie_id) = 1),
  constraint slot_target check (
       (slot in ('top_story','secondary') and post_id is not null)
    or (slot = 'mood_of_day' and mood_id is not null)
    or (slot = 'releasing_override' and movie_id is not null)
    or slot = 'ig_pinned')
);
create index homepage_slots_slot_idx on public.homepage_slots (slot, position);

------------------------------------------------------------------------------
-- 2. Rules the database enforces (the app checks first; these are the net)
------------------------------------------------------------------------------
-- Moods: an intro of 80+ characters and at least 5 live items whose movie is
-- published, to publish (PRD 8.12). Stamps published_at.
create or replace function public.enforce_mood_publish() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_live int;
begin
  if new.status in ('scheduled','published') and (tg_op = 'INSERT' or old.status is distinct from new.status or new.status = 'published') then
    if coalesce(char_length(trim(new.intro_md)), 0) < 80 then
      raise exception 'PUBLISH_BLOCKED: write an intro of at least 80 characters';
    end if;
    select count(*) into v_live
      from mood_items mi join movies m on m.id = mi.movie_id and m.status = 'published'
     where mi.mood_id = new.id and mi.is_live;
    if v_live < 5 and (tg_op = 'INSERT' or old.status is distinct from 'published') then
      raise exception 'PUBLISH_BLOCKED: a mood page needs at least 5 live picks with published movie pages (it has %)', v_live;
    end if;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger trg_moods_publish before insert or update on public.moods
  for each row execute function public.enforce_mood_publish();

-- Charts need a Chart source (PRD 8.13).
create or replace function public.check_chart_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type public.source_type;
begin
  select source_type into v_type from sources where id = new.source_id;
  if v_type is distinct from 'chart' then
    raise exception 'CHART_SOURCE: a chart position needs a source of type Chart';
  end if;
  return new;
end $$;
create trigger trg_chart_entries_check before insert or update of source_id on public.chart_entries
  for each row execute function public.check_chart_entry();

-- Unpublishing a post or mood takes it out of homepage slots (PRD 8.14).
create or replace function public.unslot_unpublished() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'published' and new.status <> 'published' then
    if tg_table_name = 'posts' then
      delete from homepage_slots where post_id = new.id;
    elsif tg_table_name = 'moods' then
      delete from homepage_slots where mood_id = new.id;
    end if;
  end if;
  return null;
end $$;
create trigger trg_posts_unslot after update of status on public.posts
  for each row execute function public.unslot_unpublished();
create trigger trg_moods_unslot after update of status on public.moods
  for each row execute function public.unslot_unpublished();

-- Mood slug changes and archiving get redirects like other content (PRD 9.11).
create trigger trg_moods_redirect before update of slug, status on public.moods
  for each row execute function public.redirect_on_change();

-- Publishing revokes open preview links, now for moods too.
create or replace function public.revoke_previews_on_publish() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    update preview_tokens set revoked_at = now()
     where entity_id = new.id and revoked_at is null
       and entity_type = case tg_table_name when 'posts' then 'post' when 'movies' then 'movie'
                                            when 'moods' then 'mood' else 'person' end;
  end if;
  return null;
end $$;
create trigger trg_moods_revoke_previews after update of status on public.moods
  for each row execute function public.revoke_previews_on_publish();

------------------------------------------------------------------------------
-- 3. Shared triggers: created_by, updated_at, went_live_at, audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['moods','mood_items','songs','chart_entries'] loop
    execute format('create trigger trg_%1$s_created_by before insert on public.%1$I
                    for each row execute function public.set_created_by()', t);
  end loop;
  foreach t in array array['moods','mood_items','songs','chart_entries','homepage_slots'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                    for each row execute function public.set_updated_at()', t);
  end loop;
  foreach t in array array['mood_items','chart_entries'] loop
    execute format('create trigger trg_%1$s_live before insert or update on public.%1$I
                    for each row execute function public.set_went_live()', t);
  end loop;
  foreach t in array array['moods','mood_items','post_moods','songs','chart_entries','homepage_slots'] loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

------------------------------------------------------------------------------
-- 4. Row Level Security (PRD 10.1, patterns A, B and C)
------------------------------------------------------------------------------
alter table public.moods          enable row level security;
alter table public.mood_items     enable row level security;
alter table public.post_moods     enable row level security;
alter table public.songs          enable row level security;
alter table public.chart_entries  enable row level security;
alter table public.homepage_slots enable row level security;

create policy moods_staff_read   on public.moods for select to authenticated using (public.is_staff());
create policy moods_staff_insert on public.moods for insert to authenticated with check (public.is_staff());
create policy moods_staff_update on public.moods for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy moods_admin_delete on public.moods for delete to authenticated using (public.is_admin());

create policy mood_items_staff_read   on public.mood_items for select to authenticated using (public.is_staff());
create policy mood_items_staff_insert on public.mood_items for insert to authenticated with check (public.is_staff());
create policy mood_items_staff_update on public.mood_items for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy mood_items_staff_delete on public.mood_items for delete to authenticated using (public.is_staff());

create policy post_moods_staff_all on public.post_moods for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy songs_staff_read   on public.songs for select to authenticated using (public.is_staff());
create policy songs_staff_insert on public.songs for insert to authenticated with check (public.is_staff());
create policy songs_staff_update on public.songs for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy songs_admin_delete on public.songs for delete to authenticated using (public.is_admin());

create policy charts_staff_read   on public.chart_entries for select to authenticated using (public.is_staff());
create policy charts_staff_insert on public.chart_entries for insert to authenticated with check (public.is_staff());
create policy charts_staff_update on public.chart_entries for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy charts_admin_delete on public.chart_entries for delete to authenticated using (public.is_admin());

create policy slots_staff_all on public.homepage_slots for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Anon never reads base tables (site read layer); staff go through RLS.
revoke all on public.moods, public.mood_items, public.post_moods, public.songs, public.chart_entries, public.homepage_slots from anon;
grant select, insert, update, delete on public.moods, public.mood_items, public.post_moods, public.songs,
      public.chart_entries, public.homepage_slots to authenticated;

-- Chart sources count as "used" in the library.
create or replace view public.source_library with (security_invoker = true) as
select s.*,
       lower(substring(s.url from '^https://([^/:?#]+)')) as domain,
       (select count(*) from public.post_sources ps where ps.source_id = s.id)
     + (select count(*) from public.movie_sources ms where ms.source_id = s.id)
     + (select count(*) from public.availability a where a.source_id = s.id)
     + (select count(*) from public.box_office_entries b where b.source_id = s.id)
     + (select count(*) from public.ott_releases o where o.source_id = s.id)
     + (select count(*) from public.chart_entries c where c.source_id = s.id) as used_by,
       exists (select 1 from public.post_sources ps join public.posts p on p.id = ps.post_id
                where ps.source_id = s.id and p.status = 'published') as used_by_published
  from public.sources s;

------------------------------------------------------------------------------
-- 5. Scheduled publishing and the daily rollover cover songs weeks too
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
                              when 'songs_week' then '["/songs/this-week"]'::jsonb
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

create or replace function public.daily_rollover() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into revalidate_queue (paths) values ('["/","/ott/this-week","/songs/this-week","/releases","/ig","/mood"]'::jsonb);
  perform public.process_revalidate_queue();
end $$;
revoke execute on function public.daily_rollover() from public, anon, authenticated;

------------------------------------------------------------------------------
-- 6. Public read layer (public PRD Appendix A, parts 6 and 7)
------------------------------------------------------------------------------
create view site.moods with (security_barrier = true) as
select mo.id, mo.slug, mo.name, mo.tagline, mo.sort_order, mo.intro_md, mo.published_at, mo.updated_at,
       mo.seo_title, mo.meta_description, mo.canonical_url, mo.noindex,
       site.media_json(mo.og_image_id) as og_image
  from public.moods mo
 where mo.status = 'published';

create view site.mood_items with (security_barrier = true) as
select mi.id, mi.mood_id, mi.position, mi.blurb, mi.is_sponsored, mi.sponsor_name,
       m.id as movie_id, m.slug as movie_slug, m.title as movie_title, m.year, m.kind, m.industry,
       m.original_language, m.languages, m.genres, m.runtime_minutes, m.certificate,
       site.media_json(m.poster_media_id) as poster
  from public.mood_items mi
  join public.moods mo on mo.id = mi.mood_id and mo.status = 'published'
  join public.movies m on m.id = mi.movie_id and m.status = 'published'
 where mi.is_live;

create view site.post_moods with (security_barrier = true) as
select pm.post_id, mo.slug as mood_slug, mo.name as mood_name
  from public.post_moods pm
  join public.posts p on p.id = pm.post_id
  join public.moods mo on mo.id = pm.mood_id
 where p.status = 'published' and p.published_at <= now() and mo.status = 'published';

create view site.songs with (security_barrier = true) as
select so.id, so.slug, so.title, so.singers, so.composer, so.lyricist, so.language,
       so.youtube_video_id, so.spotify_url, so.about_md,
       case when m.status = 'published' then m.slug end as movie_slug,
       coalesce(case when m.status = 'published' then m.title end, so.album_title) as movie_or_album_title
  from public.songs so
  left join public.movies m on m.id = so.movie_id;

create view site.chart_entries with (security_barrier = true) as
select ce.chart, ce.week_start, ce.position, ce.previous_position, ce.song_id,
       s.url as source_url, s.publisher as source_publisher
  from public.chart_entries ce
  join public.sources s on s.id = ce.source_id
 where ce.is_live;

create view site.homepage_slots with (security_barrier = true) as
select h.slot, h.post_id, h.mood_id, h.movie_id, h.override_title, h.position
  from public.homepage_slots h
  left join public.posts p on p.id = h.post_id
  left join public.moods mo on mo.id = h.mood_id
  left join public.movies m on m.id = h.movie_id
 where (h.post_id is null or (p.status = 'published' and p.published_at <= now()))
   and (h.mood_id is null or mo.status = 'published')
   and (h.movie_id is null or m.status = 'published');

grant select on site.moods, site.mood_items, site.post_moods, site.songs, site.chart_entries, site.homepage_slots
  to anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 7. Seed moods (PRD 9.12), drafts until they have 5 live picks
------------------------------------------------------------------------------
insert into public.moods (name, slug, sort_order) values
  ('Feel-good', 'feel-good', 1), ('Edge-of-seat', 'edge-of-seat', 2), ('Cry', 'cry', 3),
  ('Date night', 'date-night', 4), ('Family', 'family', 5), ('Mind-bending', 'mind-bending', 6)
on conflict (slug) do nothing;
