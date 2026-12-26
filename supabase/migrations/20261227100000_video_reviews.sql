-- Video reviews: a review line whose URL is a YouTube video. The admin reads
-- the video id from the link (as for trailers) and the public roundup embeds
-- it with a click-to-load facade. Video lines may leave the sentiment empty;
-- written lines still need one.

alter table public.reviews
  add column youtube_id text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$');

alter table public.reviews alter column sentiment drop not null;

alter table public.reviews
  add constraint reviews_sentiment_required check (sentiment is not null or youtube_id is not null);

create unique index reviews_movie_video_unique on public.reviews (movie_id, youtube_id) where youtube_id is not null;

-- New column goes last so the view can be replaced in place.
create or replace view site.reviews with (security_barrier = true) as
select r.id, r.movie_id, r.outlet, r.critic_name, r.url, r.published_on, r.rating_value, r.rating_scale,
       r.sentiment, r.verdict_line, r.quote, r.position, r.youtube_id
  from public.reviews r
  join public.movies m on m.id = r.movie_id and m.status = 'published' and m.roundup_status = 'published'
 where r.is_live;

grant select on site.reviews to anon, authenticated, service_role;
