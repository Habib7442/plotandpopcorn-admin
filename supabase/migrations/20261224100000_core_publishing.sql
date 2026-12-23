-- Phase 1: core publishing (PRD 9.6, 9.7, 9.10, 9.11, 10, 12.4, 12.5)
-- Movies, people, credits, availability, posts and their links, revisions,
-- corrections, redirects and preview tokens, with triggers and RLS.
-- post_moods arrives with moods in Phase 3.

------------------------------------------------------------------------------
-- Helper: record who created a row
------------------------------------------------------------------------------
create or replace function public.set_created_by() returns trigger
language plpgsql as $$
begin
  new.created_by := coalesce(new.created_by, auth.uid());
  return new;
end $$;

------------------------------------------------------------------------------
-- Movies and people (PRD 9.6)
------------------------------------------------------------------------------
create table public.movies (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title         text not null check (char_length(title) between 1 and 150),
  original_title text check (char_length(original_title) <= 150),
  kind          public.title_kind not null default 'film',
  year          int not null check (year between 1900 and 2100),
  industry      public.industry_type not null,
  original_language text not null check (original_language in ('hi','te','ta','ml','kn','bn','mr','pa','en','other')),
  languages     text[] not null default '{}',
  genres        text[] not null default '{}',
  synopsis_md   text check (char_length(synopsis_md) <= 800),
  release_date_india date,
  release_date_precision public.date_precision not null default 'tba',
  release_status public.release_status not null default 'announced',
  runtime_minutes int check (runtime_minutes between 1 and 400),
  certificate   public.certificate_type,
  season_count  int check (season_count > 0),
  production_houses text[] not null default '{}',
  poster_media_id   uuid references public.media(id) on delete set null,
  backdrop_media_id uuid references public.media(id) on delete set null,
  trailer_url   text check (trailer_url ~ '^https://'),
  trailer_youtube_id text check (trailer_youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  official_links jsonb not null default '{}'::jsonb,
  verdict_md    text check (char_length(verdict_md) <= 400),
  tracker_status public.page_status not null default 'draft',
  tracker_intro_md text check (char_length(tracker_intro_md) <= 1000),
  tracker_updated_at timestamptz,
  roundup_status public.page_status not null default 'draft',
  roundup_intro_md text check (char_length(roundup_intro_md) <= 1000),
  imdb_id       text check (imdb_id ~ '^tt[0-9]{7,9}$'),
  tmdb_id       int check (tmdb_id > 0),
  status        public.content_status not null default 'draft',
  published_at  timestamptz,
  seo_title     text check (char_length(seo_title) <= 60),
  meta_description text check (char_length(meta_description) <= 160),
  og_image_id   uuid references public.media(id) on delete set null,
  canonical_url text check (canonical_url ~ '^https://'),
  schema_type   public.schema_type not null default 'Movie',
  noindex       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint day_precision_needs_date check (release_date_precision <> 'day' or release_date_india is not null),
  constraint movie_not_scheduled check (status <> 'scheduled')
);
create index movies_title_trgm on public.movies using gin (title gin_trgm_ops);
create index movies_original_title_trgm on public.movies using gin (original_title gin_trgm_ops);
create index movies_release_idx on public.movies (release_date_india);

create table public.movie_sources (
  id          uuid primary key default gen_random_uuid(),
  movie_id    uuid not null references public.movies(id) on delete cascade,
  source_id   uuid not null references public.sources(id) on delete restrict,
  field       text not null check (field in ('release_date','cast','runtime','certificate','trailer','other')),
  claim       text not null check (char_length(claim) between 3 and 200),
  checked_on  date not null default current_date,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);
create index movie_sources_movie_idx on public.movie_sources (movie_id, position);

create table public.people (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  name          text not null check (char_length(name) between 1 and 120),
  also_known_as text[] not null default '{}',
  short_bio_md  text check (char_length(short_bio_md) <= 600),
  image_media_id uuid references public.media(id) on delete set null,
  official_links jsonb not null default '{}'::jsonb,
  status        public.content_status not null default 'draft',
  published_at  timestamptz,
  seo_title     text check (char_length(seo_title) <= 60),
  meta_description text check (char_length(meta_description) <= 160),
  og_image_id   uuid references public.media(id) on delete set null,
  canonical_url text check (canonical_url ~ '^https://'),
  schema_type   public.schema_type not null default 'WebPage',
  noindex       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint person_not_scheduled check (status <> 'scheduled')
);
create index people_name_trgm on public.people using gin (name gin_trgm_ops);

create table public.movie_credits (
  id            uuid primary key default gen_random_uuid(),
  movie_id      uuid not null references public.movies(id) on delete cascade,
  person_id     uuid not null references public.people(id) on delete restrict,
  role          public.credit_role not null,
  character_name text check (char_length(character_name) <= 120),
  billing_order int not null default 100 check (billing_order between 0 and 1000),
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id)
);
-- PRD: unique (movie_id, person_id, role, character_name). NULL character
-- names would never collide in a plain unique constraint, so use an index.
create unique index movie_credits_unique on public.movie_credits
  (movie_id, person_id, role, coalesce(character_name, ''));
create index movie_credits_person_idx on public.movie_credits (person_id);

create table public.availability (
  id            uuid primary key default gen_random_uuid(),
  movie_id      uuid not null references public.movies(id) on delete cascade,
  platform_id   uuid references public.platforms(id) on delete restrict,  -- null when type = 'theatre'
  type          public.availability_type not null,
  region        text not null default 'IN' check (region ~ '^[A-Z]{2}$'),
  title_url     text check (title_url ~ '^https://'),
  verified_on   date not null default current_date,
  source_id     uuid references public.sources(id) on delete restrict,
  is_live       boolean not null default false,
  went_live_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint platform_needed check (type = 'theatre' or platform_id is not null)
);
create index availability_movie_idx on public.availability (movie_id);

------------------------------------------------------------------------------
-- Posts and their links (PRD 9.7)
------------------------------------------------------------------------------
create table public.posts (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title         text not null check (char_length(title) between 10 and 70),
  answer_line   text check (char_length(answer_line) <= 220),
  excerpt       text check (char_length(excerpt) <= 300),
  body_md       text not null default '',
  top_embed_url text check (top_embed_url ~ '^https://'),
  category_id   uuid not null references public.categories(id) on delete restrict,
  language      text not null default 'en',
  translation_group_id uuid,
  featured      boolean not null default false,
  author_name   text not null default 'PlotandPopcorn Desk' check (char_length(author_name) between 2 and 80),
  verdict_md    text check (char_length(verdict_md) <= 280),
  where_to_watch_note text check (char_length(where_to_watch_note) <= 120),
  cover_media_id uuid references public.media(id) on delete set null,
  ai_assisted   boolean not null default true,
  ai_note       text check (char_length(ai_note) <= 160),
  ig_caption    text check (char_length(ig_caption) <= 2200),
  reel_outline  text check (char_length(reel_outline) <= 1000),
  status        public.content_status not null default 'draft',
  ready_for_review boolean not null default false,
  publish_at    timestamptz,
  published_at  timestamptz,
  updated_at_public timestamptz,
  seo_title     text check (char_length(seo_title) <= 60),
  meta_description text check (char_length(meta_description) <= 160),
  og_image_id   uuid references public.media(id) on delete set null,
  canonical_url text check (canonical_url ~ '^https://'),
  schema_type   public.schema_type not null default 'NewsArticle' check (schema_type in ('NewsArticle','Article')),
  noindex       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  constraint scheduled_needs_time check (status <> 'scheduled' or publish_at is not null)
);
create index posts_status_idx on public.posts (status, published_at desc);
create index posts_publish_at_idx on public.posts (publish_at) where status = 'scheduled';
create index posts_title_trgm on public.posts using gin (title gin_trgm_ops);
create index posts_slug_trgm on public.posts using gin (slug gin_trgm_ops);

create table public.post_sources (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  source_id   uuid not null references public.sources(id) on delete restrict,
  claim       text not null check (char_length(claim) between 3 and 200),
  checked_on  date not null default current_date,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id),
  unique (post_id, source_id, claim)
);
create index post_sources_post_idx on public.post_sources (post_id, position);
create index post_sources_source_idx on public.post_sources (source_id);

create table public.post_movies (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  movie_id    uuid not null references public.movies(id) on delete restrict,
  is_primary  boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (post_id, movie_id)
);
create unique index post_movies_one_primary on public.post_movies (post_id) where is_primary;
create index post_movies_movie_idx on public.post_movies (movie_id);

create table public.post_people (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  person_id   uuid not null references public.people(id) on delete restrict,
  created_at  timestamptz not null default now(),
  unique (post_id, person_id)
);
create index post_people_person_idx on public.post_people (person_id);

create table public.post_revisions (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  title       text not null,
  answer_line text,
  body_md     text not null,
  status      public.content_status not null,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);
create index post_revisions_post_idx on public.post_revisions (post_id, created_at desc);

create table public.corrections (
  id          uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('post','movie','tracker','roundup')),
  entity_id   uuid not null,
  note        text not null check (char_length(note) between 10 and 300),
  is_public   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);
create index corrections_entity_idx on public.corrections (entity_type, entity_id, created_at desc);

------------------------------------------------------------------------------
-- Redirects and preview tokens (PRD 9.10)
------------------------------------------------------------------------------
create table public.redirects (
  id            uuid primary key default gen_random_uuid(),
  from_path     text not null unique check (from_path ~ '^/[^/]' and char_length(from_path) <= 300),
  to_path       text check (to_path ~ '^/' and char_length(to_path) <= 300),
  code          int not null default 301 check (code in (301, 410)),
  hits          int not null default 0,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  constraint to_needed check (code = 410 or to_path is not null),
  constraint no_self_redirect check (to_path is distinct from from_path)
);

create table public.preview_tokens (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  entity_type   text not null check (entity_type in ('post','movie','tracker','roundup','mood','edition','person')),
  entity_id     uuid not null,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id)
);
create index preview_tokens_entity_idx on public.preview_tokens (entity_type, entity_id) where revoked_at is null;

------------------------------------------------------------------------------
-- Triggers (PRD 9.11)
------------------------------------------------------------------------------

-- created_by on insert: new tables, plus media and sources from the foundation
do $$
declare t text;
begin
  foreach t in array array['media','sources','movies','movie_sources','people','movie_credits','availability',
                           'posts','post_sources','post_revisions','corrections','redirects','preview_tokens'] loop
    execute format('create trigger trg_%1$s_created_by before insert on public.%1$I
                    for each row execute function public.set_created_by()', t);
  end loop;
end $$;

-- updated_at / updated_by
do $$
declare t text;
begin
  foreach t in array array['movies','people','availability','posts'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                    for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- Row audit (post_revisions and preview_tokens are logged by app events instead)
do $$
declare t text;
begin
  foreach t in array array['posts','post_sources','post_movies','post_people','movies','movie_sources','people',
                           'movie_credits','availability','redirects','corrections'] loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- Post revisions: snapshot the old text when title, answer line or body changes
create or replace function public.snapshot_post_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.title is distinct from new.title
     or old.body_md is distinct from new.body_md
     or old.answer_line is distinct from new.answer_line then
    insert into post_revisions (post_id, title, answer_line, body_md, status, created_by)
    values (old.id, old.title, old.answer_line, old.body_md, old.status, auth.uid());
  end if;
  return new;
end $$;
create trigger trg_posts_revision before update on public.posts
  for each row execute function public.snapshot_post_revision();

-- Publish gate (the app checks too; this is the safety net)
create or replace function public.enforce_post_publish() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sources int;
  v_needs_movie boolean;
  v_movies int;
  v_require_visual boolean;
begin
  if new.status in ('scheduled','published')
     and (tg_op = 'INSERT' or old.status is distinct from new.status or new.status = 'published') then
    select count(*) into v_sources from post_sources where post_id = new.id;
    if v_sources < 1 then
      raise exception 'PUBLISH_BLOCKED: add at least one source';
    end if;
    if coalesce(char_length(new.answer_line), 0) < 30 then
      raise exception 'PUBLISH_BLOCKED: answer line is required (30 to 220 characters)';
    end if;
    select require_cover_or_embed into v_require_visual from site_settings limit 1;
    if coalesce(v_require_visual, true) and new.cover_media_id is null and new.top_embed_url is null then
      raise exception 'PUBLISH_BLOCKED: add a cover image or a top embed';
    end if;
    select requires_movie into v_needs_movie from categories where id = new.category_id;
    if v_needs_movie then
      select count(*) into v_movies from post_movies where post_id = new.id;
      if v_movies < 1 then
        raise exception 'PUBLISH_BLOCKED: this category needs a linked movie';
      end if;
    end if;
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
    if new.status = 'published' and new.updated_at_public is null then
      new.updated_at_public := new.published_at;
    end if;
    new.ready_for_review := false;
  end if;
  return new;
end $$;
create trigger trg_posts_publish before insert or update on public.posts
  for each row execute function public.enforce_post_publish();

-- A live (published or scheduled) post must keep at least one source.
-- Skipped when the post itself is being deleted (cascade).
create or replace function public.protect_last_source() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from posts p where p.id = old.post_id and p.status in ('published','scheduled'))
     and (select count(*) from post_sources where post_id = old.post_id) <= 1 then
    raise exception 'PUBLISH_BLOCKED: a live post must keep at least one source';
  end if;
  return old;
end $$;
create trigger trg_post_sources_protect before delete on public.post_sources
  for each row execute function public.protect_last_source();

-- went_live_at for child rows
create or replace function public.set_went_live() returns trigger
language plpgsql as $$
begin
  if new.is_live and (tg_op = 'INSERT' or not old.is_live) then
    new.went_live_at := now();
  end if;
  return new;
end $$;
create trigger trg_availability_live before insert or update on public.availability
  for each row execute function public.set_went_live();

-- Public URL prefix per table (keep in step with publish_due and the public site)
create or replace function public.public_path(p_table text, p_slug text) returns text
language sql immutable as $$
  select case p_table
           when 'posts'    then '/news/'
           when 'movies'   then '/movie/'
           when 'people'   then '/people/'
           when 'moods'    then '/mood/'
           when 'editions' then '/'
           else '/' end || p_slug;
$$;

-- Redirect on slug change of published content (301) and on archive (410)
create or replace function public.redirect_on_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old text := public_path(tg_table_name, old.slug);
  v_new text := public_path(tg_table_name, new.slug);
begin
  -- The new path is live again: drop any rule that would send it elsewhere.
  if new.status = 'published' then
    delete from redirects where from_path = v_new;
  end if;

  if old.slug is distinct from new.slug and old.status = 'published' then
    insert into redirects (from_path, to_path, code, created_by)
    values (v_old, v_new, 301, auth.uid())
    on conflict (from_path) do update set to_path = excluded.to_path, code = 301;
    -- repoint older redirects that targeted the old path
    update redirects set to_path = v_new where to_path = v_old and from_path <> v_new;
  end if;

  if new.status = 'archived' and old.status = 'published' then
    insert into redirects (from_path, to_path, code, created_by)
    values (v_new, null, 410, auth.uid())
    on conflict (from_path) do update set to_path = null, code = 410;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['posts','movies','people'] loop
    execute format('create trigger trg_%1$s_redirect before update of slug, status on public.%1$I
                    for each row execute function public.redirect_on_change()', t);
  end loop;
end $$;

-- Publishing revokes open preview links (PRD 12.4)
create or replace function public.revoke_previews_on_publish() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    update preview_tokens set revoked_at = now()
     where entity_id = new.id and revoked_at is null
       and entity_type = case tg_table_name when 'posts' then 'post' when 'movies' then 'movie' else 'person' end;
  end if;
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['posts','movies','people'] loop
    execute format('create trigger trg_%1$s_revoke_previews after update of status on public.%1$I
                    for each row execute function public.revoke_previews_on_publish()', t);
  end loop;
end $$;

-- Movie/person published_at on first publish
create or replace function public.set_published_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger trg_movies_published_at before insert or update on public.movies
  for each row execute function public.set_published_at();
create trigger trg_people_published_at before insert or update on public.people
  for each row execute function public.set_published_at();

------------------------------------------------------------------------------
-- Scheduling (PRD 12.5). The cron job is set up in the next migration.
------------------------------------------------------------------------------
create or replace function public.publish_due() returns void
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  v_paths  jsonb := '[]'::jsonb;
  v_url    text;
  v_secret text;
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
      -- once per item per day, so the job doesn't flood the audit log
      insert into audit_log (actor_kind, action, entity_type, entity_id, summary)
      select 'system', 'publish_failed', 'posts', r.id, sqlerrm
       where not exists (select 1 from audit_log
                          where entity_id = r.id and action = 'publish_failed'
                            and at > now() - interval '1 day');
    end;
  end loop;

  if jsonb_array_length(v_paths) > 0 then
    insert into audit_log (actor_kind, action, entity_type, summary)
    values ('system', 'publish', 'posts', 'Scheduled publish: ' || (select string_agg(p, ', ') from jsonb_array_elements_text(v_paths) p));

    -- Tell the public site to refresh. Isolated, so a missing secret or a
    -- network error never undoes the publishes above.
    begin
      select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'site_url';
      select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'revalidate_secret';
      if v_url is not null and v_secret is not null then
        perform net.http_post(
          url     := v_url || '/api/revalidate',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-revalidate-secret', v_secret),
          body    := jsonb_build_object('paths',
                       v_paths || '["/","/sitemap.xml","/news-sitemap.xml","/ig"]'::jsonb)
        );
      end if;
    exception when others then
      insert into audit_log (actor_kind, action, entity_type, summary)
      values ('system', 'revalidate_failed', 'posts', left(sqlerrm, 300));
    end;
  end if;
end $$;
revoke execute on function public.publish_due() from public, anon, authenticated;

------------------------------------------------------------------------------
-- Admin search (PRD 7): posts, movies and people by partial title
------------------------------------------------------------------------------
create or replace function public.admin_search(p_q text, p_limit int default 10)
returns table (entity_type text, id uuid, title text, slug text, status public.content_status, score real)
language sql stable security invoker set search_path = public as $$
  with q as (select lower(trim(p_q)) as s)
  (select 'post', p.id, p.title, p.slug, p.status,
          greatest(similarity(p.title, q.s), similarity(p.slug, q.s)) as score
     from posts p, q
    where p.title ilike '%' || q.s || '%' or p.slug ilike '%' || q.s || '%' or p.title % q.s
    order by score desc, p.updated_at desc limit p_limit)
  union all
  (select 'movie', m.id, m.title || ' (' || m.year || ')', m.slug, m.status,
          greatest(similarity(m.title, q.s), similarity(coalesce(m.original_title, ''), q.s), similarity(m.slug, q.s))
     from movies m, q
    where m.title ilike '%' || q.s || '%' or m.original_title ilike '%' || q.s || '%'
       or m.slug ilike '%' || q.s || '%' or m.title % q.s
    order by 6 desc, m.updated_at desc limit p_limit)
  union all
  (select 'person', pe.id, pe.name, pe.slug, pe.status,
          greatest(similarity(pe.name, q.s), similarity(pe.slug, q.s))
     from people pe, q
    where pe.name ilike '%' || q.s || '%' or pe.slug ilike '%' || q.s || '%' or pe.name % q.s
    order by 6 desc, pe.updated_at desc limit p_limit);
$$;
revoke execute on function public.admin_search(text, int) from public, anon;
grant execute on function public.admin_search(text, int) to authenticated;

-- Possible duplicate movies while creating one (PRD 8.5)
create or replace function public.similar_movies(p_title text, p_limit int default 5)
returns table (id uuid, title text, year int, slug text, score real)
language sql stable security invoker set search_path = public as $$
  select m.id, m.title, m.year, m.slug,
         greatest(similarity(m.title, p_title), similarity(coalesce(m.original_title, ''), p_title)) as score
    from movies m
   where m.title % p_title or m.original_title % p_title or m.title ilike '%' || p_title || '%'
   order by score desc
   limit p_limit;
$$;
revoke execute on function public.similar_movies(text, int) from public, anon;
grant execute on function public.similar_movies(text, int) to authenticated;

------------------------------------------------------------------------------
-- Library views for the admin lists (PRD 8.15, 8.16). security_invoker, so
-- the caller's RLS applies to every table they read.
------------------------------------------------------------------------------
create view public.source_library with (security_invoker = true) as
select s.*,
       lower(substring(s.url from '^https://([^/:?#]+)')) as domain,
       (select count(*) from public.post_sources ps where ps.source_id = s.id)
     + (select count(*) from public.movie_sources ms where ms.source_id = s.id)
     + (select count(*) from public.availability a where a.source_id = s.id) as used_by,
       exists (select 1 from public.post_sources ps join public.posts p on p.id = ps.post_id
                where ps.source_id = s.id and p.status = 'published') as used_by_published
  from public.sources s;

create view public.media_library with (security_invoker = true) as
select m.*,
       pr.display_name as uploaded_by_name,
       (select count(*) from public.posts p where p.cover_media_id = m.id or p.og_image_id = m.id)
     + (select count(*) from public.movies mv where mv.poster_media_id = m.id or mv.backdrop_media_id = m.id or mv.og_image_id = m.id)
     + (select count(*) from public.people pe where pe.image_media_id = m.id or pe.og_image_id = m.id)
     + (select count(*) from public.platforms pl where pl.logo_media_id = m.id) as used_by
  from public.media m
  left join public.profiles pr on pr.id = m.created_by;

revoke all on public.source_library, public.media_library from anon;
grant select on public.source_library, public.media_library to authenticated;

------------------------------------------------------------------------------
-- Row Level Security (PRD 10)
------------------------------------------------------------------------------
alter table public.movies         enable row level security;
alter table public.movie_sources  enable row level security;
alter table public.people         enable row level security;
alter table public.movie_credits  enable row level security;
alter table public.availability   enable row level security;
alter table public.posts          enable row level security;
alter table public.post_sources   enable row level security;
alter table public.post_movies    enable row level security;
alter table public.post_people    enable row level security;
alter table public.post_revisions enable row level security;
alter table public.corrections    enable row level security;
alter table public.redirects      enable row level security;
alter table public.preview_tokens enable row level security;

-- A. Top-level content with status
create policy posts_public_read  on public.posts for select to anon, authenticated
  using (status = 'published' and published_at <= now());
create policy posts_staff_read   on public.posts for select to authenticated using (public.is_staff());
create policy posts_staff_insert on public.posts for insert to authenticated with check (public.is_staff());
create policy posts_staff_update on public.posts for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy posts_admin_delete on public.posts for delete to authenticated using (public.is_admin());

create policy movies_public_read  on public.movies for select to anon, authenticated using (status = 'published');
create policy movies_staff_read   on public.movies for select to authenticated using (public.is_staff());
create policy movies_staff_insert on public.movies for insert to authenticated with check (public.is_staff());
create policy movies_staff_update on public.movies for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy movies_admin_delete on public.movies for delete to authenticated using (public.is_admin());

create policy people_public_read  on public.people for select to anon, authenticated using (status = 'published');
create policy people_staff_read   on public.people for select to authenticated using (public.is_staff());
create policy people_staff_insert on public.people for insert to authenticated with check (public.is_staff());
create policy people_staff_update on public.people for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy people_admin_delete on public.people for delete to authenticated using (public.is_admin());

-- B. Child rows with is_live
create policy avail_public_read on public.availability for select to anon, authenticated
  using (is_live and exists (select 1 from public.movies m where m.id = movie_id and m.status = 'published'));
create policy avail_staff_read   on public.availability for select to authenticated using (public.is_staff());
create policy avail_staff_insert on public.availability for insert to authenticated with check (public.is_staff());
create policy avail_staff_update on public.availability for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy avail_admin_delete on public.availability for delete to authenticated using (public.is_admin());

-- C. Join and detail tables of posts: public when the post is public; staff
-- manage them (removing the last source of a live post is blocked by trigger)
create policy ps_public_read on public.post_sources for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.published_at <= now()));
create policy ps_staff_read   on public.post_sources for select to authenticated using (public.is_staff());
create policy ps_staff_insert on public.post_sources for insert to authenticated with check (public.is_staff());
create policy ps_staff_update on public.post_sources for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy ps_staff_delete on public.post_sources for delete to authenticated using (public.is_staff());

create policy pm_public_read on public.post_movies for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.published_at <= now()));
create policy pm_staff_read   on public.post_movies for select to authenticated using (public.is_staff());
create policy pm_staff_insert on public.post_movies for insert to authenticated with check (public.is_staff());
create policy pm_staff_update on public.post_movies for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy pm_staff_delete on public.post_movies for delete to authenticated using (public.is_staff());

create policy pp_public_read on public.post_people for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.published_at <= now()));
create policy pp_staff_read   on public.post_people for select to authenticated using (public.is_staff());
create policy pp_staff_insert on public.post_people for insert to authenticated with check (public.is_staff());
create policy pp_staff_update on public.post_people for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy pp_staff_delete on public.post_people for delete to authenticated using (public.is_staff());

-- D. Reference tables readable by everyone; staff write
create policy credits_public_read  on public.movie_credits for select to anon, authenticated using (true);
create policy credits_staff_insert on public.movie_credits for insert to authenticated with check (public.is_staff());
create policy credits_staff_update on public.movie_credits for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy credits_staff_delete on public.movie_credits for delete to authenticated using (public.is_staff());

create policy ms_public_read  on public.movie_sources for select to anon, authenticated using (true);
create policy ms_staff_insert on public.movie_sources for insert to authenticated with check (public.is_staff());
create policy ms_staff_update on public.movie_sources for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy ms_staff_delete on public.movie_sources for delete to authenticated using (public.is_staff());

-- E. Private and special tables
create policy revisions_staff_read on public.post_revisions for select to authenticated using (public.is_staff());
-- revisions are written only by the security-definer snapshot trigger

create policy corrections_public_read on public.corrections for select to anon, authenticated using (is_public);
create policy corrections_staff_read   on public.corrections for select to authenticated using (public.is_staff());
create policy corrections_staff_insert on public.corrections for insert to authenticated with check (public.is_staff());
create policy corrections_admin_update on public.corrections for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy corrections_admin_delete on public.corrections for delete to authenticated using (public.is_admin());

create policy redirects_public_read  on public.redirects for select to anon, authenticated using (true);
create policy redirects_staff_insert on public.redirects for insert to authenticated with check (public.is_staff());
create policy redirects_admin_update on public.redirects for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy redirects_admin_delete on public.redirects for delete to authenticated using (public.is_admin());

-- Preview tokens: staff manage them; the public site checks a token with the
-- service role (read-only lookup by hash), so anon has no access.
create policy preview_staff on public.preview_tokens for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Table privileges for the new tables come from the default privileges set in
-- 20261223120300_grants.sql. Keep the audit-style tables append-only:
revoke insert, update, delete on public.post_revisions from anon, authenticated;
revoke all on public.preview_tokens from anon;
