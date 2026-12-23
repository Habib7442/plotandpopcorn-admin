-- Redirect loops: the admin checks that a 301's target has no rule of its own,
-- but two saves at the same time (A -> B and B -> A) could both pass that check.
-- This trigger repeats the check under a transaction lock, so redirect writes
-- are serialised and the second of two conflicting saves is refused.
--
-- redirect_on_change (slug change of live content) stays compatible: it deletes
-- the rule from the new path before inserting old -> new, and repoints older
-- rules straight to the new path.

create or replace function public.guard_redirect_chain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- One redirect writer at a time (released at commit or rollback).
  perform pg_advisory_xact_lock(hashtext('public.redirects'));
  if new.to_path is not null
     and exists (select 1 from redirects where from_path = new.to_path and id <> new.id) then
    raise exception 'REDIRECT_CHAIN: % already has a redirect of its own. Point straight to the final page.', new.to_path;
  end if;
  return new;
end $$;

create trigger trg_redirects_chain before insert or update of from_path, to_path on public.redirects
  for each row execute function public.guard_redirect_chain();
