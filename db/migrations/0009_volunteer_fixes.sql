-- Fixes from the review of 0008.

-- Counts once for each statement. Counting once for each row was too slow for an event with 1000 people.
drop trigger count_confirmed on public.applications;
create or replace function public.count_confirmed() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.events e set confirmed_count = confirmed_count + c.change
    from (select event_id, count(*)::int as change from added where status = 'confirmed' group by event_id) c where e.id = c.event_id;
  elsif tg_op = 'DELETE' then
    update public.events e set confirmed_count = confirmed_count - c.change
    from (select event_id, count(*)::int as change from gone where status = 'confirmed' group by event_id) c where e.id = c.event_id;
  else
    update public.events e set confirmed_count = confirmed_count + c.change
    from (select event_id, sum(change)::int as change from (
        select event_id, 1 as change from added where status = 'confirmed'
        union all select event_id, -1 from gone where status = 'confirmed') both_sides
      group by event_id having sum(change) <> 0) c where e.id = c.event_id;
  end if;
  return null;
end $$;
create trigger count_added after insert on public.applications
referencing new table as added for each statement execute function public.count_confirmed();
create trigger count_changed after update on public.applications
referencing old table as gone new table as added for each statement execute function public.count_confirmed();
create trigger count_gone after delete on public.applications
referencing old table as gone for each statement execute function public.count_confirmed();

create or replace function auth.fill_places(p_event uuid) returns void
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event for update;
  if not found or e.status <> 'published' or e.join_type <> 'instant' or e.closes_at <= now() or e.confirmed_count >= e.capacity then
    return;
  end if;
  with next as (
    select w.id from public.applications w
    where w.event_id = p_event and w.status = 'waitlisted' and not auth.is_busy(w.user_id, e.id, e.starts_at, e.ends_at)
    order by w.queued_at, w.id limit e.capacity - e.confirmed_count),
  moved_up as (
    update public.applications a set status = 'confirmed', confirmed_at = now() from next where a.id = next.id returning a.user_id)
  insert into auth.mail (user_id, event_id, kind, starts_at) select user_id, e.id, 'promoted', e.starts_at from moved_up
  on conflict (user_id, event_id, kind) do update
    set starts_at = excluded.starts_at, created_at = now(), next_try_at = now(), tries = 0;
end $$;

-- An NGO that saves an event ten times in a row must not send everyone ten emails, so this news
-- waits ten minutes and goes out once. Close to the event it goes at once.
create or replace function auth.tell(p_user text, p_event uuid, p_kind text, p_starts_at timestamptz) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into auth.mail as m (user_id, event_id, kind, starts_at, next_try_at) values (p_user, p_event, p_kind, p_starts_at,
    case when p_kind = 'changed' and p_starts_at > now() + interval '3 hours' then now() + interval '10 minutes' else now() end)
  on conflict (user_id, event_id, kind) do update
    set starts_at = excluded.starts_at, created_at = now(), tries = 0,
      next_try_at = case when m.tries = 0 then least(m.next_try_at, excluded.next_try_at) else excluded.next_try_at end
$$;

create or replace function auth.before_event_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.capacity < new.confirmed_count then raise exception 'CAPACITY_TOO_LOW'; end if;
  -- People who joined online never agreed to show this NGO their phone number.
  if new.mode <> old.mode and exists (select from public.applications
    where event_id = new.id and status in ('pending', 'confirmed', 'waitlisted')) then raise exception 'MODE_LOCKED'; end if;
  if (new.starts_at, new.ends_at, new.mode, new.venue, new.city, new.state, new.pin)
    is distinct from (old.starts_at, old.ends_at, old.mode, old.venue, old.city, old.state, old.pin) then
    new.moved := true;
    update public.applications set reminded = 0 where event_id = new.id and reminded > 0;
  end if;
  -- An edited event of a new NGO goes back to an admin in a second step. Volunteers hear about it once it is approved.
  if old.status = 'published' and new.status = 'submitted' then
    delete from auth.mail where event_id = new.id and kind = 'changed' and created_at = now();
    if found then new.moved := true; end if;
  end if;
  if new.status = 'published' and new.moved then
    perform auth.tell_volunteers(new.id, 'changed', new.starts_at);
    new.moved := false;
  end if;
  return new;
end $$;

create or replace function public.join_event(p_id uuid, p_needs text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_user text := public.current_user_id();
  v_born date;
  v_status text;
  v_owner text;
  e public.events;
begin
  select "dateOfBirth" into v_born from auth."user" where id = v_user;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  -- One join at a time for each person, so two events at the same hour cannot both be confirmed.
  perform pg_advisory_xact_lock(hashtextextended('join:' || v_user, 0));
  -- The lock on the event makes everyone who wants the last place wait in line.
  select * into e from public.events where id = p_id for update;
  if not found or e.status <> 'published' or e.closes_at <= now() or not public.ngo_is_verified(e.ngo_id) then
    raise exception 'JOIN_CLOSED';
  end if;
  select status into v_status from public.applications where event_id = p_id and user_id = v_user;
  if v_status in ('pending', 'confirmed', 'waitlisted') then return v_status; end if;
  if v_status = 'rejected' then raise exception 'NOT_ACCEPTED'; end if;

  select owner_id into v_owner from public.ngos where id = e.ngo_id;
  if v_owner = v_user then raise exception 'OWN_EVENT'; end if;
  if extract(year from age((e.starts_at at time zone e.timezone)::date, v_born)) < e.minimum_age then raise exception 'TOO_YOUNG'; end if;
  if e.mode = 'in_person' and not exists (select from public.volunteer_private where user_id = v_user) then
    raise exception 'CONTACT_REQUIRED';
  end if;
  if auth.is_busy(v_user, e.id, e.starts_at, e.ends_at) then raise exception 'BUSY'; end if;

  -- A place can be free without anyone having left, as when an account was deleted. Those who wait go first.
  if e.confirmed_count < e.capacity then
    perform auth.fill_places(p_id);
    select * into e from public.events where id = p_id;
  end if;
  v_status := case when e.join_type = 'approval' then 'pending' when e.confirmed_count < e.capacity then 'confirmed' else 'waitlisted' end;
  insert into public.applications (event_id, user_id, status, needs, confirmed_at)
  values (p_id, v_user, v_status, nullif(btrim(p_needs), ''), case when v_status = 'confirmed' then now() end)
  on conflict (event_id, user_id) do update set status = excluded.status, needs = excluded.needs,
    confirmed_at = excluded.confirmed_at, queued_at = clock_timestamp(), reminded = 0;
  perform auth.tell(v_user, p_id, v_status, e.starts_at);
  -- At most one email an hour, however many people ask.
  if v_status = 'pending' and coalesce(e.told_ngo_at, '-infinity') < now() - interval '1 hour' then
    update public.events set told_ngo_at = now() where id = p_id;
    perform auth.tell(v_owner, p_id, 'applied', e.starts_at);
  end if;
  return v_status;
end $$;

create or replace function auth.queue_reminders() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  -- What someone wrote about their health is deleted, not only hidden, a week after the event.
  update public.applications a set needs = null from public.events e
  where e.id = a.event_id and a.needs is not null and e.ends_at < now() - interval '7 days';
  delete from auth.mail where tries >= 5 and next_try_at < now() - interval '7 days';
  with due as (
    update public.applications a set reminded = case when e.starts_at <= now() + interval '3 hours' then 2 else 1 end
    from public.events e
    where e.id = a.event_id and a.status = 'confirmed' and e.status = 'published' and public.ngo_is_verified(e.ngo_id)
      and e.starts_at > now() and (
        (a.reminded < 1 and e.starts_at <= now() + interval '48 hours' and e.starts_at > now() + interval '3 hours'
          and a.confirmed_at < now() - interval '12 hours')
        or (a.reminded < 2 and e.starts_at <= now() + interval '3 hours' and a.confirmed_at < now() - interval '1 hour'))
    returning a.user_id, e.id, e.starts_at)
  select auth.tell(user_id, id, 'reminder', starts_at) from due
$$;
