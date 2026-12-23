-- Scheduled publishing (PRD 12.5): run publish_due() every 5 minutes inside
-- Supabase (Vercel Hobby cron runs too rarely).
--
-- The revalidation call needs two Vault secrets. Add them once in the SQL
-- editor (never in a migration, so they stay out of git):
--   select vault.create_secret('https://plotandpopcorn.site', 'site_url');
--   select vault.create_secret('<REVALIDATE_SECRET>', 'revalidate_secret');
-- Until they exist, publish_due() still publishes and skips the call.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

grant usage on schema cron to postgres;

select cron.schedule('publish-scheduled', '*/5 * * * *', $$select public.publish_due()$$);
