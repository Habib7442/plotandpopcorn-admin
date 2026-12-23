-- PlotandPopcorn admin: reference data (PRD 9.12)
-- Kept in a migration, not seed.sql, so the hosted project gets it too.
-- Safe to re-run: every insert skips rows that already exist.

insert into public.site_settings default values
on conflict (id) do nothing;

insert into public.categories (name, slug, requires_movie, min_words, sort_order) values
  ('News',       'news',       false, 250, 1),
  ('Box office', 'box-office', true,  250, 2),
  ('OTT',        'ott',        true,  200, 3),
  ('Music',      'music',      false, 150, 4),
  ('Trailer',    'trailer',    true,  150, 5),
  ('Explainer',  'explainer',  false, 400, 6),
  ('Watch list', 'watch-list', false, 300, 7)
on conflict (slug) do nothing;

-- Check each platform domain before launch; this list is a starting point.
insert into public.platforms (name, slug, website_domain, sort_order) values
  ('Netflix',     'netflix',       'netflix.com',     1),
  ('Prime Video', 'prime-video',   'primevideo.com',  2),
  ('JioHotstar',  'jiohotstar',    'jiohotstar.com',  3),
  ('ZEE5',        'zee5',          'zee5.com',        4),
  ('SonyLIV',     'sonyliv',       'sonyliv.com',     5),
  ('Apple TV+',   'apple-tv-plus', 'tv.apple.com',    6),
  ('Aha',         'aha',           'aha.video',       7),
  ('Sun NXT',     'sun-nxt',       'sunnxt.com',      8),
  ('YouTube',     'youtube',       'youtube.com',     9)
on conflict (slug) do nothing;

-- Moods are seeded with the moods table in Phase 3.
