-- Removing an unused Sanity image vs uploading the same file again (Sanity
-- reuses the asset id for identical files). Without coordination a removal can
-- delete the file between an upload's Sanity call and its media insert.
--
-- The removal first marks the orphan row (removing_at), then checks media.
-- A media insert or asset change locks the same orphan row and is refused
-- while a removal is in progress or just finished, so one of the two always
-- sees the other: either the removal finds the media row and stops, or the
-- upload fails and can be retried a couple of minutes later.

alter table public.sanity_orphans
  add column removing_at timestamptz,
  add column removed_at  timestamptz;

create or replace function public.guard_media_asset() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_removing timestamptz;
begin
  if tg_op = 'UPDATE' and new.sanity_asset_id is not distinct from old.sanity_asset_id then
    return new;
  end if;
  -- FOR SHARE waits for an in-flight removal's row lock, then reads its marker.
  select removing_at into v_removing
    from sanity_orphans where asset_id = new.sanity_asset_id
     for share;
  if v_removing is not null and v_removing > now() - interval '2 minutes' then
    raise exception 'ASSET_BEING_REMOVED: This image file was just removed from storage. Upload it again in a couple of minutes.';
  end if;
  return new;
end $$;

create trigger trg_media_guard_asset before insert or update of sanity_asset_id on public.media
  for each row execute function public.guard_media_asset();

-- Returns 'ok' (go ahead and delete the file), 'in_use' (a media row exists;
-- taken off the list) or 'gone' (not on the list).
create or replace function public.begin_orphan_removal(p_asset text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Only admins can remove images.';
  end if;
  update sanity_orphans set removing_at = now()
   where asset_id = p_asset and removed_at is null;
  if not found then
    return 'gone';
  end if;
  if exists (select 1 from media where sanity_asset_id = p_asset) then
    delete from sanity_orphans where asset_id = p_asset;
    return 'in_use';
  end if;
  return 'ok';
end $$;

-- After the Sanity call: p_removed marks the row done (hidden from the list,
-- kept as the marker), otherwise the removal is called off.
create or replace function public.end_orphan_removal(p_asset text, p_removed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Only admins can remove images.';
  end if;
  if p_removed then
    update sanity_orphans set removed_at = now() where asset_id = p_asset;
  else
    update sanity_orphans set removing_at = null where asset_id = p_asset and removed_at is null;
  end if;
end $$;

revoke execute on function public.begin_orphan_removal(text) from public, anon;
revoke execute on function public.end_orphan_removal(text, boolean) from public, anon;
grant execute on function public.begin_orphan_removal(text) to authenticated;
grant execute on function public.end_orphan_removal(text, boolean) to authenticated;
revoke execute on function public.guard_media_asset() from public, anon, authenticated;
