-- The domain is decided: plotandpopcorn.site (PRD 18).
-- Only fills the value if nobody has set one yet.
update public.site_settings
   set site_url = 'https://plotandpopcorn.site'
 where site_url is null;
