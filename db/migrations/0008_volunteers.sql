-- Volunteers: what they like, joining, the waiting list, and the emails about it.

create table public.volunteers (
  user_id text primary key references auth."user" (id) on delete cascade,
  city text not null check (char_length(city) between 1 and 60),
  state text not null check (char_length(state) between 1 and 60),
  causes text[] not null default '{}' check (cardinality(causes) <= 5),
  languages text[] not null default '{}' check (cardinality(languages) <= 5),
  days text not null default 'any' check (days in ('any', 'weekday', 'weekend')),
  mode text not null default 'any' check (mode in ('any', 'in_person', 'online'))
);

-- Apart from the preferences, so that a page about those cannot show these by mistake.
create table public.volunteer_private (
  user_id text primary key references auth."user" (id) on delete cascade,
  phone text not null check (phone ~ '^\+?[0-9]{8,15}$'),
  emergency_name text not null check (char_length(emergency_name) between 1 and 80),
  emergency_phone text not null check (emergency_phone ~ '^\+?[0-9]{8,15}$')
);
alter table public.volunteers enable row level security;
alter table public.volunteer_private enable row level security;
create policy "only your own" on public.volunteers for all to volunteerhub_app
  using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());
create policy "only your own" on public.volunteer_private for all to volunteerhub_app
  using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());
grant select, insert, update, delete on public.volunteers, public.volunteer_private to volunteerhub_app;

-- One row for each volunteer and event, however often they join and leave.
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id text not null references auth."user" (id) on delete cascade,
  status text not null check (status in ('pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn', 'event_cancelled')),
  needs text check (char_length(needs) <= 500),
  -- The place in the line. Joining again starts at the back.
  queued_at timestamptz not null default clock_timestamp(),
  confirmed_at timestamptz,
  -- 0: no reminder sent, 1: the first, 2: the last.
  reminded int not null default 0,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index on public.applications (user_id);
alter table public.applications enable row level security;
create policy "only your own" on public.applications for select to volunteerhub_app using (user_id = public.current_user_id());
grant select on public.applications to volunteerhub_app;

-- The check is the last guard: no mistake elsewhere can give away more places than there are.
alter table public.events
  add column confirmed_count int not null default 0,
  add column moved boolean not null default false,
  add column told_ngo_at timestamptz,
  add constraint events_never_overfull check (confirmed_count between 0 and capacity);

create function public.count_confirmed() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_change int := 0;
begin
  if tg_op <> 'INSERT' and old.status = 'confirmed' then v_change := v_change - 1; end if;
  if tg_op <> 'DELETE' and new.status = 'confirmed' then v_change := v_change + 1; end if;
  if v_change <> 0 then
    update public.events set confirmed_count = confirmed_count + v_change where id = coalesce(new.event_id, old.event_id);
  end if;
  return null;
end $$;
create trigger count_confirmed after insert or update of status or delete on public.applications
for each row execute function public.count_confirmed();

-- Emails that wait to be sent. In the auth schema, because sending needs addresses,
-- which page queries must never reach. A row is deleted once its email is sent.
create table auth.mail (
  id bigint generated always as identity primary key,
  user_id text not null references auth."user" (id) on delete cascade,
  -- Not a reference: the news that an event is gone must outlive it.
  event_id uuid not null,
  kind text not null,
  starts_at timestamptz not null,
  created_at timestamptz not null default now(),
  next_try_at timestamptz not null default now(),
  tries int not null default 0,
  unique (user_id, event_id, kind)
);
create index on auth.mail (next_try_at);
grant select, delete on auth.mail to volunteerhub_auth;

create function auth.tell(p_user text, p_event uuid, p_kind text, p_starts_at timestamptz) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into auth.mail (user_id, event_id, kind, starts_at) values (p_user, p_event, p_kind, p_starts_at)
  on conflict (user_id, event_id, kind) do update
    set starts_at = excluded.starts_at, created_at = now(), next_try_at = now(), tries = 0
$$;

create function auth.tell_volunteers(p_event uuid, p_kind text, p_starts_at timestamptz) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  select auth.tell(user_id, p_event, p_kind, p_starts_at) from public.applications
  where event_id = p_event and status in ('pending', 'confirmed', 'waitlisted') order by queued_at
$$;

-- Whether this person already has a confirmed place at another event at that time.
create function auth.is_busy(p_user text, p_event uuid, p_starts_at timestamptz, p_ends_at timestamptz) returns boolean
language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (
    select from public.applications a join public.events e on e.id = a.event_id
    where a.user_id = p_user and a.status = 'confirmed' and e.id <> p_event and e.status in ('published', 'submitted')
      and e.starts_at < p_ends_at and e.ends_at > p_starts_at)
$$;

-- Gives free places to the front of the waiting list, until the last time to join.
-- After that nobody gets a place by surprise. Where the NGO accepts people, the NGO chooses.
create function auth.fill_places(p_event uuid) returns void
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  a record;
begin
  loop
    select * into e from public.events where id = p_event for update;
    exit when not found or e.status <> 'published' or e.join_type <> 'instant' or e.closes_at <= now() or e.confirmed_count >= e.capacity;
    select w.id, w.user_id into a from public.applications w
    where w.event_id = p_event and w.status = 'waitlisted' and not auth.is_busy(w.user_id, e.id, e.starts_at, e.ends_at)
    order by w.queued_at, w.id limit 1;
    exit when not found;
    update public.applications set status = 'confirmed', confirmed_at = now() where id = a.id;
    perform auth.tell(a.user_id, e.id, 'promoted', e.starts_at);
  end loop;
end $$;

-- These run for whoever changes the event, so they need the rights of the owner of the tables.
create function auth.before_event_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.capacity < new.confirmed_count then raise exception 'CAPACITY_TOO_LOW'; end if;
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
create trigger before_event_change before update on public.events for each row execute function auth.before_event_change();

create function auth.after_event_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.status is distinct from old.status and new.ends_at > now() then
    if new.status = 'cancelled' then
      -- Nothing else about this event matters any more.
      delete from auth.mail where event_id = new.id;
      perform auth.tell_volunteers(new.id, 'cancelled', new.starts_at);
      update public.applications set status = 'event_cancelled'
      where event_id = new.id and status in ('pending', 'confirmed', 'waitlisted');
    elsif new.status = 'suspended' then
      perform auth.tell_volunteers(new.id, 'hidden', new.starts_at);
    elsif old.status = 'suspended' and new.status = 'published' then
      perform auth.tell_volunteers(new.id, 'shown', new.starts_at);
    end if;
  end if;
  perform auth.fill_places(new.id);
  return null;
end $$;
create trigger after_event_change after update of status, capacity, join_type, closes_at on public.events
for each row execute function auth.after_event_change();

-- An event that was returned to the NGO is a draft again, and a draft can be deleted.
create function auth.before_event_delete() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from auth.mail where event_id = old.id;
  if old.ends_at > now() then perform auth.tell_volunteers(old.id, 'cancelled', old.starts_at); end if;
  return old;
end $$;
create trigger before_event_delete before delete on public.events for each row execute function auth.before_event_delete();

-- The events of an NGO disappear and return together with its approval.
create function auth.after_ngo_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if (old.status = 'verified') <> (new.status = 'verified') then
    perform auth.tell_volunteers(e.id, case when new.status = 'verified' then 'shown' else 'hidden' end, e.starts_at)
    from public.events e where e.ngo_id = new.id and e.status = 'published' and e.ends_at > now();
  end if;
  return null;
end $$;
create trigger after_ngo_change after update of status on public.ngos for each row execute function auth.after_ngo_change();

-- Joins as the signed-in person. Returns where they stand. Asking twice changes nothing.
create function public.join_event(p_id uuid, p_needs text) returns text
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

create function public.leave_event(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform from public.events where id = p_id and starts_at > now() for update;
  if not found then raise exception 'LEAVE_CLOSED'; end if;
  update public.applications set status = 'withdrawn', needs = null, confirmed_at = null
  where event_id = p_id and user_id = public.current_user_id() and status in ('pending', 'confirmed', 'waitlisted');
  if not found then return; end if;
  delete from auth.mail where event_id = p_id and user_id = public.current_user_id();
  perform auth.fill_places(p_id);
end $$;

-- The NGO decides about one person: 'confirmed', 'waitlisted' or 'rejected'.
create function public.decide_application(p_id uuid, p_decision text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  a public.applications;
begin
  select v.* into e from public.events v join public.ngos n on n.id = v.ngo_id
  where v.id = (select event_id from public.applications where id = p_id)
    and n.owner_id = public.current_user_id() and n.status = 'verified'
  for update of v;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if e.status <> 'published' or e.starts_at <= now() then raise exception 'EVENT_CLOSED'; end if;
  select * into a from public.applications where id = p_id for update;
  if a.status not in ('pending', 'waitlisted') or a.status = p_decision
    or coalesce(p_decision, '') not in ('confirmed', 'waitlisted', 'rejected') then raise exception 'CHANGED'; end if;
  if p_decision = 'confirmed' then
    if e.confirmed_count >= e.capacity then raise exception 'EVENT_FULL'; end if;
    if auth.is_busy(a.user_id, e.id, e.starts_at, e.ends_at) then raise exception 'VOLUNTEER_BUSY'; end if;
  end if;
  update public.applications set status = p_decision, confirmed_at = case when p_decision = 'confirmed' then now() end where id = p_id;
  perform auth.tell(a.user_id, e.id, p_decision, e.starts_at);
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'application.' || p_decision, e.ngo_id, e.id, p_id::text);
end $$;

-- The people of one event, for the NGO that runs it. Phone numbers only for a confirmed
-- place, and nothing personal but the name from 7 days after the event.
create function public.event_volunteers(p_event uuid)
returns table (id uuid, name text, status text, queued_at timestamptz, needs text, phone text, emergency_name text, emergency_phone text)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.id, u.name, a.status, a.queued_at,
    case when e.ends_at > now() - interval '7 days' then a.needs end,
    case when a.status = 'confirmed' and e.ends_at > now() - interval '7 days' then p.phone end,
    case when a.status = 'confirmed' and e.ends_at > now() - interval '7 days' then p.emergency_name end,
    case when a.status = 'confirmed' and e.ends_at > now() - interval '7 days' then p.emergency_phone end
  from public.applications a
  join public.events e on e.id = a.event_id
  join public.ngos n on n.id = e.ngo_id
  join auth."user" u on u.id = a.user_id
  left join public.volunteer_private p on p.user_id = a.user_id and e.mode = 'in_person'
  where a.event_id = p_event and n.owner_id = public.current_user_id() and n.status = 'verified'
    and a.status in ('pending', 'confirmed', 'waitlisted')
  order by a.queued_at, a.id
$$;

-- The events the signed-in person joined, or one of them. Place, link and coordinator
-- are left out unless the event is on, because an admin may have hidden it for a reason.
create function public.my_events(p_event uuid default null)
returns table (id uuid, title text, starts_at timestamptz, ends_at timestamptz, mode text, city text, ngo_name text, status text,
  state text, line int, venue text, coordinator_name text, coordinator_phone text, meeting_url text)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.mode, case when s.state = 'on' then e.city end, n.legal_name, a.status, s.state,
    case when a.status = 'waitlisted' then (select count(*)::int from public.applications b
      where b.event_id = e.id and b.status = 'waitlisted' and (b.queued_at, b.id) <= (a.queued_at, a.id)) end,
    case when s.state = 'on' then e.venue end, p.coordinator_name, p.coordinator_phone, p.meeting_url
  from public.applications a
  join public.events e on e.id = a.event_id
  join public.ngos n on n.id = e.ngo_id
  cross join lateral (select case when e.status = 'cancelled' then 'cancelled'
    when e.status = 'published' and n.status = 'verified' then 'on' else 'hidden' end as state) s
  left join public.event_private p on p.event_id = e.id and a.status = 'confirmed' and s.state = 'on'
    and e.ends_at > now() - interval '7 days'
  where a.user_id = public.current_user_id() and (p_event is null or e.id = p_event)
  order by e.starts_at desc limit 100
$$;

grant execute on function public.join_event(uuid, text), public.leave_event(uuid), public.decide_application(uuid, text),
  public.event_volunteers(uuid), public.my_events(uuid) to volunteerhub_app;

-- Both for the mail sender only. Reminders: two days before, and three hours before.
-- Someone who joined a moment ago already has an email with the time.
create function auth.queue_reminders() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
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

-- Two senders never take the same email. One that was not sent is tried again later, 5 times in all.
create function auth.take_mail() returns table (id bigint, tries int, email text, kind text, event_id uuid, starts_at timestamptz)
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  with taken as (
    update auth.mail m set tries = m.tries + 1, next_try_at = now() + interval '5 minutes' * (m.tries + 1)
    where m.id in (select q.id from auth.mail q where q.next_try_at <= now() and q.tries < 5 order by q.id limit 20 for update skip locked)
    returning m.*)
  select t.id, t.tries, u.email, t.kind, t.event_id, coalesce(e.starts_at, t.starts_at)
  from taken t join auth."user" u on u.id = t.user_id left join public.events e on e.id = t.event_id order by t.id
$$;
revoke execute on all functions in schema auth from public;
grant execute on function auth.queue_reminders(), auth.take_mail() to volunteerhub_auth;
