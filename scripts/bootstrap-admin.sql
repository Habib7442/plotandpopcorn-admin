-- One-time: make the first admin.
--
-- 1. In the Supabase dashboard: Authentication > Users > Add user > Create new user.
--    Enter the owner's email and a strong password (12+ characters), and tick
--    "Auto confirm user".
-- 2. Replace the email below, then run this in the SQL editor.
--
-- Every later user is invited from /admin/settings/users.

insert into public.profiles (id, display_name, role)
select id, 'Habib', 'admin'
  from auth.users
 where email = 'owner@example.com'
on conflict (id) do update set role = 'admin', is_active = true;
