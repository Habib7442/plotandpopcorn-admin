-- Public PRD change S9 (Phase 4): optional SEO title and description for a
-- movie's box office tracker and review roundup pages. Empty = the generated
-- text. Same limits as the common SEO block.

alter table public.movies
  add column tracker_seo_title        text check (char_length(tracker_seo_title) <= 60),
  add column tracker_meta_description text check (char_length(tracker_meta_description) <= 160),
  add column roundup_seo_title        text check (char_length(roundup_seo_title) <= 60),
  add column roundup_meta_description text check (char_length(roundup_meta_description) <= 160);

-- New columns go at the end so the view can be replaced in place.
create or replace view site.movies with (security_barrier = true) as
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
       site.media_json(coalesce(m.og_image_id, m.backdrop_media_id, m.poster_media_id)) as og_image,
       case when m.tracker_status = 'published' then m.tracker_seo_title end as tracker_seo_title,
       case when m.tracker_status = 'published' then m.tracker_meta_description end as tracker_meta_description,
       case when m.roundup_status = 'published' then m.roundup_seo_title end as roundup_seo_title,
       case when m.roundup_status = 'published' then m.roundup_meta_description end as roundup_meta_description
  from public.movies m
 where m.status = 'published';
