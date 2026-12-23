-- Table privileges for the API roles.
--
-- Newer Supabase projects do not grant table privileges to anon,
-- authenticated and service_role by default. Without these grants every
-- query is refused before RLS runs. RLS (enabled on every table) still
-- decides which rows each role can read or change.

grant usage on schema public to anon, authenticated, service_role;

-- Public readers: RLS limits them to the public-read policies.
grant select on all tables in schema public to anon;

-- Signed-in staff: RLS limits each statement by role.
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Server-side service client (invites, failed sign-in logging).
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- Tables and sequences created by later migrations get the same privileges.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

-- The audit log is append-only through log_event / triggers.
revoke insert, update, delete on public.audit_log from anon, authenticated;
