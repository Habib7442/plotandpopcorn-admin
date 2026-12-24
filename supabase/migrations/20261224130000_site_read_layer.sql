-- =====================================================================
-- Public read layer for the PlotandPopcorn website: schema "site"
-- (public prd section 6 and Appendix A, Phase P0/P1 part)
--
-- Differences from Appendix A:
--   * Only views over tables that exist after admin Phase 1. Views for
--     box office, reviews, OTT, moods, songs, editions and homepage slots
--     are added with the admin phases that create those tables.
--   * Images live in Sanity (not Supabase Storage): media JSON carries
--     `url` (media.sanity_url) instead of a storage path.
--
-- Maintenance rule: each view's WHERE clause must match the public-read RLS
-- policy of its base table. When a publish rule changes, change both.
-- Supabase's linter flags these as "security definer views"; that is
-- deliberate (public prd 6.1): they show only public columns of public rows.
-- =====================================================================

-- 0. Columns the public site needs (public prd 22.1: S2, S3, S4)
alter table public.movies
  add column if not exists content_updated_at timestamptz,   -- public dateModified for movie pages
  add column if not exists roundup_updated_at timestamptz;   -- "Updated" on reviews roundups (trigger comes with reviews)
alter table public.site_settings
  add column if not exists social_links jsonb not null default '{}'::jsonb;  -- {"instagram":"https://..."}

-- 1. Schema and access
create schema if not exists site;
grant usage on schema site to anon, authenticated, service_role;

-- The public site reads ONLY from site.*. Base tables are closed to anon so
-- internal columns (posts.ig_caption, posts.reel_outline, sources.notes,
-- created_by ...) can't be read through the Data API with the anon key.
-- The admin never reads as anon (staff are signed in), so it is unaffected.
revoke select on all tables in schema public from anon;
alter default privileges in schema public revoke select on tables from anon;

-- Media as a small JSON object (used inside other views)
create or replace function site.media_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'url', m.sanity_url, 'width', m.width, 'height', m.height,
           'alt', m.alt_text, 'caption', m.caption, 'credit', m.credit, 'origin', m.origin)
    from media m where m.id = p_id;
$$;

-- 2. Settings and reference data
create view site.settings with (security_barrier = true) as
select s.site_name, s.tagline, s.site_url, s.default_author_name, s.default_ai_note,
       s.enabled_languages, s.embed_allowlist, s.takedown_email, s.social_links
  from public.site_settings s;

create view site.categories with (security_barrier = true) as
select c.id, c.name, c.slug, c.description, c.sort_order from public.categories c;

create view site.platforms with (security_barrier = true) as
select p.id, p.name, p.slug, p.website_domain, p.sort_order, site.media_json(p.logo_media_id) as logo
  from public.platforms p where p.is_active;

create view site.redirects with (security_barrier = true) as
select r.from_path, r.to_path, r.code from public.redirects r;

-- 3. Posts
create view site.posts with (security_barrier = true) as
select p.id, p.slug, p.title, p.answer_line, coalesce(p.excerpt, p.answer_line) as excerpt,
       p.body_md, p.top_embed_url, p.language, p.translation_group_id, p.featured, p.author_name,
       p.verdict_md, p.where_to_watch_note, p.ai_assisted, p.ai_note,
       p.published_at, coalesce(p.updated_at_public, p.published_at) as modified_at,
       p.seo_title, p.meta_description, p.canonical_url, p.schema_type, p.noindex,
       c.slug as category_slug, c.name as category_name,
       site.media_json(p.cover_media_id) as cover,
       site.media_json(coalesce(p.og_image_id, p.cover_media_id)) as og_image
  from public.posts p
  join public.categories c on c.id = p.category_id
 where p.status = 'published' and p.published_at <= now();

create view site.post_sources with (security_barrier = true) as
select ps.post_id, ps.position, ps.claim, ps.checked_on,
       s.url, s.publisher, s.page_title, s.source_type, s.archived_url
  from public.post_sources ps
  join public.sources s on s.id = ps.source_id
  join public.posts p on p.id = ps.post_id
 where p.status = 'published' and p.published_at <= now();

create view site.post_movies with (security_barrier = true) as
select pm.post_id, pm.is_primary, m.id as movie_id, m.slug as movie_slug, m.title as movie_title, m.year
  from public.post_movies pm
  join public.posts p on p.id = pm.post_id
  join public.movies m on m.id = pm.movie_id
 where p.status = 'published' and p.published_at <= now() and m.status = 'published';

create view site.post_people with (security_barrier = true) as
select pp.post_id, pe.id as person_id, pe.slug as person_slug, pe.name as person_name
  from public.post_people pp
  join public.posts p on p.id = pp.post_id
  join public.people pe on pe.id = pp.person_id
 where p.status = 'published' and p.published_at <= now() and pe.status = 'published';

-- 4. Movies, people, credits, availability
create view site.movies with (security_barrier = true) as
select m.id, m.slug, m.title, m.original_title, m.kind, m.year, m.industry, m.original_language,
       m.languages, m.genres, m.synopsis_md, m.release_date_india, m.release_date_precision,
       m.release_status, m.runtime_minutes, m.certificate, m.season_count, m.production_houses,
       m.trailer_youtube_id, m.official_links, m.verdict_md,
       (m.tracker_status = 'published') as has_tracker,
       case when m.tracker_status = 'published' then m.tracker_intro_md end as tracker_intro_md,
       m.tracker_updated_at,
       (m.roundup_status = 'published') as has_roundup,
       case when m.roundup_status = 'published' then m.roundup_intro_md end as roundup_intro_md,
       m.roundup_updated_at,
       m.published_at, coalesce(m.content_updated_at, m.published_at) as modified_at,
       m.seo_title, m.meta_description, m.canonical_url, m.schema_type, m.noindex,
       site.media_json(m.poster_media_id) as poster,
       site.media_json(m.backdrop_media_id) as backdrop,
       site.media_json(coalesce(m.og_image_id, m.backdrop_media_id, m.poster_media_id)) as og_image
  from public.movies m
 where m.status = 'published';

create view site.movie_sources with (security_barrier = true) as
select ms.movie_id, ms.field, ms.claim, ms.checked_on, ms.position,
       s.url, s.publisher, s.source_type
  from public.movie_sources ms
  join public.movies m on m.id = ms.movie_id and m.status = 'published'
  join public.sources s on s.id = ms.source_id;

create view site.people with (security_barrier = true) as
select pe.id, pe.slug, pe.name, pe.also_known_as, pe.short_bio_md, pe.official_links,
       pe.published_at, pe.seo_title, pe.meta_description, pe.canonical_url, pe.noindex,
       site.media_json(pe.image_media_id) as image,
       site.media_json(coalesce(pe.og_image_id, pe.image_media_id)) as og_image
  from public.people pe
 where pe.status = 'published';

-- Credits on published movies. The person's NAME shows even if their page is
-- a draft (a credit is a public fact); person_slug is null unless published.
create view site.movie_credits with (security_barrier = true) as
select mc.movie_id, m.slug as movie_slug, m.title as movie_title, m.year, m.kind,
       m.release_date_india, m.release_status,
       mc.person_id, pe.name as person_name,
       case when pe.status = 'published' then pe.slug end as person_slug,
       mc.role, mc.character_name, mc.billing_order
  from public.movie_credits mc
  join public.movies m on m.id = mc.movie_id and m.status = 'published'
  join public.people pe on pe.id = mc.person_id;

create view site.availability with (security_barrier = true) as
select a.movie_id, a.type, a.region, a.title_url, a.verified_on,
       pl.name as platform_name, pl.slug as platform_slug, pl.website_domain as platform_domain,
       site.media_json(pl.logo_media_id) as platform_logo,
       s.url as source_url, s.publisher as source_publisher
  from public.availability a
  join public.movies m on m.id = a.movie_id and m.status = 'published'
  left join public.platforms pl on pl.id = a.platform_id
  left join public.sources s on s.id = a.source_id
 where a.is_live;

-- 5. Corrections (public prd S7)
create view site.corrections with (security_barrier = true) as
select c.id, c.entity_type, c.entity_id, c.note, c.created_at,
       coalesce(p.slug, m.slug) as entity_slug,
       coalesce(p.title, m.title) as entity_title
  from public.corrections c
  left join public.posts p on c.entity_type = 'post' and p.id = c.entity_id
  left join public.movies m on c.entity_type in ('movie','tracker','roundup') and m.id = c.entity_id
 where c.is_public
   and ( (c.entity_type = 'post' and p.status = 'published' and p.published_at <= now())
      or (c.entity_type = 'movie' and m.status = 'published')
      or (c.entity_type = 'tracker' and m.status = 'published' and m.tracker_status = 'published')
      or (c.entity_type = 'roundup' and m.status = 'published' and m.roundup_status = 'published'));

-- 6. Search (published content only; runs over the views above)
create or replace function site.search(q text, lim int default 20)
returns table (kind text, slug text, title text, subtitle text, image jsonb, score real)
language sql stable set search_path = site, public, extensions as $$
  with term as (select trim(q) as t where char_length(trim(q)) between 2 and 80)
  select * from (
    select 'movie'::text, m.slug, m.title, (m.year::text || ' · ' || m.industry::text), m.poster,
           greatest(similarity(m.title, t.t), similarity(coalesce(m.original_title,''), t.t))
      from site.movies m, term t
     where m.title ilike '%' || t.t || '%' or coalesce(m.original_title,'') ilike '%' || t.t || '%'
        or similarity(m.title, t.t) > 0.25
    union all
    select 'post', p.slug, p.title, p.category_name, p.cover, similarity(p.title, t.t)
      from site.posts p, term t
     where p.title ilike '%' || t.t || '%' or similarity(p.title, t.t) > 0.25
    union all
    select 'person', pe.slug, pe.name, null, pe.image, similarity(pe.name, t.t)
      from site.people pe, term t
     where pe.name ilike '%' || t.t || '%' or similarity(pe.name, t.t) > 0.3
  ) r(kind, slug, title, subtitle, image, score)
  order by score desc, title
  limit least(greatest(lim, 1), 50);
$$;

-- 7. Grants on the public layer (service_role reads too, for previews' helpers)
grant select on all tables in schema site to anon, authenticated, service_role;
grant execute on all functions in schema site to anon, authenticated, service_role;
