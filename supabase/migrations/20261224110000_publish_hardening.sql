-- Hardening after review of the Phase 1 schema.
-- 1. Last-source guard: lock the parent post, and cover moving a source row
--    to another post.
-- 2. Media can't be deleted while referenced: RESTRICT instead of SET NULL,
--    so a reference added after the app's "unused" check still blocks it.
-- 3. Revalidation calls to the public site are queued and retried; pg_net
--    sends each request once and does not retry.

------------------------------------------------------------------------------
-- 1. Last-source guard
------------------------------------------------------------------------------
create or replace function public.protect_last_source() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_status public.content_status;
begin
  if tg_op = 'UPDATE' and old.post_id = new.post_id then
    return new;  -- claim, position, date checked ... change freely
  end if;

  -- Lock the post first: concurrent removals (or a publish, whose trigger
  -- runs with the post row locked) wait here and then see the real count.
  -- When the post itself is being deleted, the cascade finds no row and
  -- the removal is allowed.
  select status into v_status from posts where id = old.post_id for update;
  if v_status in ('published','scheduled')
     and (select count(*) from post_sources where post_id = old.post_id) <= 1 then
    raise exception 'PUBLISH_BLOCKED: a live post must keep at least one source';
  end if;

  if tg_op = 'UPDATE' then return new; end if;
  return old;
end $$;

drop trigger trg_post_sources_protect on public.post_sources;
create trigger trg_post_sources_protect before delete or update of post_id on public.post_sources
  for each row execute function public.protect_last_source();

------------------------------------------------------------------------------
-- 2. Media references: RESTRICT
------------------------------------------------------------------------------
alter table public.posts
  drop constraint posts_cover_media_id_fkey,
  add constraint posts_cover_media_id_fkey foreign key (cover_media_id) references public.media(id) on delete restrict,
  drop constraint posts_og_image_id_fkey,
  add constraint posts_og_image_id_fkey foreign key (og_image_id) references public.media(id) on delete restrict;

alter table public.movies
  drop constraint movies_poster_media_id_fkey,
  add constraint movies_poster_media_id_fkey foreign key (poster_media_id) references public.media(id) on delete restrict,
  drop constraint movies_backdrop_media_id_fkey,
  add constraint movies_backdrop_media_id_fkey foreign key (backdrop_media_id) references public.media(id) on delete restrict,
  drop constraint movies_og_image_id_fkey,
  add constraint movies_og_image_id_fkey foreign key (og_image_id) references public.media(id) on delete restrict;

alter table public.people
  drop constraint people_image_media_id_fkey,
  add constraint people_image_media_id_fkey foreign key (image_media_id) references public.media(id) on delete restrict,
  drop constraint people_og_image_id_fkey,
  add constraint people_og_image_id_fkey foreign key (og_image_id) references public.media(id) on delete restrict;

alter table public.platforms
  drop constraint platforms_logo_fk,
  add constraint platforms_logo_fk foreign key (logo_media_id) references public.media(id) on delete restrict;

------------------------------------------------------------------------------
-- 3. Revalidation queue with retries
------------------------------------------------------------------------------
create table public.revalidate_queue (
  id              bigint generated always as identity primary key,
  paths           jsonb not null check (jsonb_typeof(paths) = 'array'),
  request_id      bigint,                 -- pg_net request in flight
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_status     int,
  last_error      text,
  created_at      timestamptz not null default now(),
  done_at         timestamptz,
  failed_at       timestamptz             -- gave up after max attempts
);
create index revalidate_queue_open_idx on public.revalidate_queue (next_attempt_at) where done_at is null and failed_at is null;

alter table public.revalidate_queue enable row level security;
create policy revalidate_queue_staff_read on public.revalidate_queue for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.revalidate_queue from anon, authenticated;
revoke all on public.revalidate_queue from anon;

-- Checks finished requests, retries failures with back-off, and sends due ones.
-- Never raises: a revalidation problem must not affect publishing.
create or replace function public.process_revalidate_queue() returns void
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  v_resp   record;
  v_url    text;
  v_secret text;
  c_max    constant int := 12;   -- about a day of retries with the back-off below
begin
  -- 1. Results of requests already sent
  for r in select * from revalidate_queue where done_at is null and failed_at is null and request_id is not null
           for update skip locked loop
    begin
      select status_code, timed_out, error_msg into v_resp from net._http_response where id = r.request_id;
      if not found then
        -- still in flight, or the response was purged: resend after a while
        if r.next_attempt_at < now() - interval '30 minutes' then
          update revalidate_queue set request_id = null, last_error = 'no response recorded' where id = r.id;
        end if;
      elsif v_resp.status_code between 200 and 299 then
        update revalidate_queue set done_at = now(), last_status = v_resp.status_code, last_error = null where id = r.id;
      else
        update revalidate_queue
           set request_id = null,
               last_status = v_resp.status_code,
               last_error = left(coalesce(v_resp.error_msg, case when v_resp.timed_out then 'timed out' end, 'HTTP ' || v_resp.status_code), 300),
               next_attempt_at = now() + least(interval '4 hours', interval '5 minutes' * power(2, r.attempts - 1)),
               failed_at = case when r.attempts >= c_max then now() end
         where id = r.id;
        if r.attempts >= c_max then
          insert into audit_log (actor_kind, action, entity_type, summary)
          values ('system', 'revalidate_failed', 'site',
                  left('Gave up refreshing ' || r.paths::text || ': ' || coalesce(v_resp.error_msg, 'HTTP ' || v_resp.status_code), 300));
        end if;
      end if;
    exception when others then
      null;  -- e.g. pg_net not installed; try again next run
    end;
  end loop;

  -- 2. Send what is due
  begin
    select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'site_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'revalidate_secret';
  exception when others then
    v_url := null;
  end;
  if v_url is null or v_secret is null then
    return;  -- secrets not set yet; the queue waits until they are
  end if;

  for r in select * from revalidate_queue
            where done_at is null and failed_at is null and request_id is null and next_attempt_at <= now()
            order by id limit 20
            for update skip locked loop
    begin
      update revalidate_queue
         set request_id = net.http_post(
               url     := v_url || '/api/revalidate',
               headers := jsonb_build_object('Content-Type', 'application/json', 'x-revalidate-secret', v_secret),
               body    := jsonb_build_object('paths', r.paths),
               timeout_milliseconds := 10000),
             attempts = attempts + 1,
             next_attempt_at = now()
       where id = r.id;
    exception when others then
      update revalidate_queue
         set attempts = attempts + 1, last_error = left(sqlerrm, 300),
             next_attempt_at = now() + interval '15 minutes'
       where id = r.id;
    end;
  end loop;
exception when others then
  null;
end $$;
revoke execute on function public.process_revalidate_queue() from public, anon, authenticated;

-- publish_due: same per-item subtransactions; the refresh is queued instead of
-- sent once, then the queue is processed (also on runs with nothing to publish).
create or replace function public.publish_due() returns void
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  v_paths  jsonb := '[]'::jsonb;
begin
  for r in
    select id, slug from posts
     where status = 'scheduled' and publish_at <= now()
     order by publish_at
     for update skip locked
  loop
    begin
      update posts
         set status = 'published', published_at = coalesce(published_at, publish_at)
       where id = r.id;
      v_paths := v_paths || to_jsonb(public_path('posts', r.slug));
    exception when others then
      insert into audit_log (actor_kind, action, entity_type, entity_id, summary)
      select 'system', 'publish_failed', 'posts', r.id, sqlerrm
       where not exists (select 1 from audit_log
                          where entity_id = r.id and action = 'publish_failed'
                            and at > now() - interval '1 day');
    end;
  end loop;

  if jsonb_array_length(v_paths) > 0 then
    insert into audit_log (actor_kind, action, entity_type, summary)
    values ('system', 'publish', 'posts', 'Scheduled publish: ' || (select string_agg(p, ', ') from jsonb_array_elements_text(v_paths) p));
    insert into revalidate_queue (paths)
    values (v_paths || '["/","/sitemap.xml","/news-sitemap.xml","/ig"]'::jsonb);
  end if;

  perform public.process_revalidate_queue();
end $$;
revoke execute on function public.publish_due() from public, anon, authenticated;

-- The admin queues refreshes for manual publishes through this (Phase 1 posts).
create or replace function public.queue_revalidate(p_paths text[]) returns void
language sql security definer set search_path = public as $$
  insert into revalidate_queue (paths)
  select to_jsonb(p_paths)
   where public.is_staff() and cardinality(p_paths) between 1 and 50
     and not exists (select 1 from unnest(p_paths) p where p !~ '^/');
$$;
revoke execute on function public.queue_revalidate(text[]) from public, anon;
grant execute on function public.queue_revalidate(text[]) to authenticated;
