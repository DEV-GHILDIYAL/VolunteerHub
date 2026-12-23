-- Attendance, verified hours, certificates and feedback.

alter table public.applications drop constraint applications_status_check;
alter table public.applications add constraint applications_status_check
  check (status in ('pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn', 'event_cancelled', 'attended', 'no_show'));
alter table public.events add column attendance_reminded int not null default 0;

-- What the NGO wrote down. It gives no hours until the NGO submits the list.
create table public.attendance (
  application_id uuid primary key references public.applications (id) on delete cascade,
  arrived_at timestamptz,
  left_at timestamptz,
  absent boolean not null default false,
  -- An admin took the hours back, and the NGO cannot give them again.
  revoked_at timestamptz,
  check (left_at is null or left_at > arrived_at),
  check (left_at is null or arrived_at is not null),
  check (not absent or arrived_at is null)
);
alter table public.attendance enable row level security;

-- Every hour given or taken back is a new row. A row never changes.
create table public.reward_ledger (
  id bigint generated always as identity primary key,
  user_id text not null references auth."user" (id) on delete cascade,
  application_id uuid not null references public.applications (id) on delete cascade,
  minutes int not null check (minutes <> 0),
  reason text not null check (reason in ('attended', 'corrected', 'revoked')),
  day date not null,
  actor_id text not null,
  created_at timestamptz not null default now(),
  check (reason <> 'attended' or minutes > 0)
);
-- The last guard: one attendance can never be rewarded twice.
create unique index reward_once on public.reward_ledger (application_id) where reason = 'attended';
create index on public.reward_ledger (application_id);
create index on public.reward_ledger (user_id, day);
alter table public.reward_ledger enable row level security;
create policy "only your own" on public.reward_ledger for select to volunteerhub_app using (user_id = public.current_user_id());
grant select on public.reward_ledger to volunteerhub_app;

create function public.never_change() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$ begin raise exception 'LEDGER_IS_FINAL'; end $$;
create trigger never_change before update on public.reward_ledger for each row execute function public.never_change();

-- For one event, or for reaching a number of hours. Whether it is still true is
-- worked out from the ledger each time, so taking hours back is enough.
create table public.certificates (
  code text primary key default upper(substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 16)) check (code ~ '^[0-9A-F]{16}$'),
  user_id text not null references auth."user" (id) on delete cascade,
  application_id uuid unique references public.applications (id) on delete cascade,
  milestone int check (milestone in (15, 50)),
  issued_at timestamptz not null default now(),
  check (num_nonnulls(application_id, milestone) = 1),
  unique (user_id, milestone)
);
alter table public.certificates enable row level security;
create policy "only your own" on public.certificates for select to volunteerhub_app using (user_id = public.current_user_id());
grant select on public.certificates to volunteerhub_app;

create table public.feedback (
  application_id uuid primary key references public.applications (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;

-- Used inside the functions below only.
create function public.minutes_of(p_application uuid) returns int
language sql stable
set search_path = pg_catalog, pg_temp
as $$ select coalesce(sum(minutes), 0)::int from public.reward_ledger where application_id = p_application $$;

-- Someone who came, or did not, still held a place.
create or replace function public.count_confirmed() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.events e set confirmed_count = confirmed_count + c.change
    from (select event_id, count(*)::int as change from added where status in ('confirmed', 'attended', 'no_show') group by event_id) c where e.id = c.event_id;
  elsif tg_op = 'DELETE' then
    update public.events e set confirmed_count = confirmed_count - c.change
    from (select event_id, count(*)::int as change from gone where status in ('confirmed', 'attended', 'no_show') group by event_id) c where e.id = c.event_id;
  else
    update public.events e set confirmed_count = confirmed_count + c.change
    from (select event_id, sum(change)::int as change from (
        select event_id, 1 as change from added where status in ('confirmed', 'attended', 'no_show')
        union all select event_id, -1 from gone where status in ('confirmed', 'attended', 'no_show')) both_sides
      group by event_id having sum(change) <> 0) c where e.id = c.event_id;
  end if;
  return null;
end $$;

-- The event, locked, if the signed-in person runs it and its list is open:
-- from the start until 72 hours after the end, so a paper list can be typed in.
create function public.open_attendance(p_event uuid) returns public.events
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
begin
  select v.* into e from public.events v join public.ngos n on n.id = v.ngo_id
  where v.id = p_event and n.owner_id = public.current_user_id() and n.status = 'verified' for update of v;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if e.status <> 'published' or now() < e.starts_at - interval '1 hour' or now() > e.ends_at + interval '72 hours' then
    raise exception 'ATTENDANCE_CLOSED';
  end if;
  return e;
end $$;

-- Writes down one person. No times and not absent clears what was written.
create function public.mark_attendance(p_application uuid, p_arrived_at timestamptz, p_left_at timestamptz, p_absent boolean) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  a public.applications;
begin
  e := public.open_attendance((select event_id from public.applications where id = p_application));
  select * into a from public.applications where id = p_application;
  if a.status not in ('confirmed', 'attended', 'no_show') then raise exception 'CHANGED'; end if;
  if exists (select from public.attendance where application_id = p_application and revoked_at is not null) then raise exception 'HOURS_REVOKED'; end if;
  if p_absent and p_arrived_at is not null or p_left_at is not null and (p_arrived_at is null or p_left_at <= p_arrived_at) then
    raise exception 'WRONG_TIMES';
  end if;
  if p_arrived_at < e.starts_at - interval '1 hour' or p_arrived_at >= e.ends_at or p_left_at > e.ends_at + interval '1 hour'
    or greatest(p_arrived_at, p_left_at) > now() + interval '1 minute' then
    raise exception 'OUTSIDE_EVENT';
  end if;
  -- Nobody is at two places at once.
  perform pg_advisory_xact_lock(hashtextextended('hours:' || a.user_id, 0));
  if exists (select from public.attendance t join public.applications b on b.id = t.application_id
    where b.user_id = a.user_id and b.id <> a.id and t.arrived_at < coalesce(p_left_at, p_arrived_at) and t.left_at > p_arrived_at) then
    raise exception 'ELSEWHERE';
  end if;
  insert into public.attendance (application_id, arrived_at, left_at, absent) values (p_application, p_arrived_at, p_left_at, p_absent)
  on conflict (application_id) do update set arrived_at = excluded.arrived_at, left_at = excluded.left_at, absent = excluded.absent;
end $$;

-- Gives the hours for everyone who is written down. Safe to run again: it only adds what changed.
-- Time counts inside the hours of the event, rounded down to 15 minutes. Less than
-- 30 minutes is nothing, and one day is 6 hours at most.
create function public.submit_attendance(p_event uuid) returns int
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  r record;
  v_day date;
  v_had int;
  v_minutes int;
  v_total int;
  v_done int := 0;
begin
  e := public.open_attendance(p_event);
  v_day := (e.starts_at at time zone e.timezone)::date;
  if exists (select from public.attendance t join public.applications a on a.id = t.application_id
    where a.event_id = p_event and t.arrived_at is not null and t.left_at is null and t.revoked_at is null) then raise exception 'LEFT_MISSING'; end if;
  -- Always in the same order, so two lists submitted together cannot block each other.
  for r in select a.id, a.user_id, a.status, t.arrived_at, t.left_at, t.absent
    from public.applications a join public.attendance t on t.application_id = a.id
    where a.event_id = p_event and a.status in ('confirmed', 'attended', 'no_show') and t.revoked_at is null
      and (t.absent or t.left_at is not null)
    order by a.user_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('hours:' || r.user_id, 0));
    v_had := public.minutes_of(r.id);
    v_minutes := 0;
    if not r.absent then
      v_minutes := greatest(0, floor(extract(epoch from least(r.left_at, e.ends_at) - greatest(r.arrived_at, e.starts_at)) / 900)::int * 15);
      if v_minutes < 30 then v_minutes := 0; end if;
      v_minutes := greatest(0, least(v_minutes, 360 - (select coalesce(sum(l.minutes), 0)::int from public.reward_ledger l
        where l.user_id = r.user_id and l.day = v_day and l.application_id <> r.id)));
    end if;
    if v_minutes <> v_had then
      insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id)
      values (r.user_id, r.id, v_minutes - v_had,
        case when exists (select from public.reward_ledger where application_id = r.id) then 'corrected' else 'attended' end,
        v_day, public.current_user_id());
    end if;
    if v_minutes > 0 then
      insert into public.certificates (user_id, application_id) values (r.user_id, r.id) on conflict do nothing;
      select sum(minutes) into v_total from public.reward_ledger where user_id = r.user_id;
      insert into public.certificates (user_id, milestone) select r.user_id, m from unnest(array[15, 50]) m where v_total >= m * 60
      on conflict do nothing;
    end if;
    if v_minutes <> v_had or r.status <> (case when r.absent then 'no_show' else 'attended' end) then
      update public.applications set status = case when r.absent then 'no_show' else 'attended' end where id = r.id;
      delete from auth.mail where user_id = r.user_id and event_id = p_event and kind in ('hours', 'no_show');
      perform auth.tell(r.user_id, p_event, case when r.absent then 'no_show' else 'hours' end, e.starts_at);
      v_done := v_done + 1;
    end if;
  end loop;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'attendance.submit', e.ngo_id, p_event, v_done::text);
  return v_done;
end $$;

-- An admin takes back the hours of one person, or of everyone at an event.
create function public.revoke_hours(p_event uuid, p_application uuid, p_reason text) returns int
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  r record;
  v_done int := 0;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'REVOKE_REASON_REQUIRED'; end if;
  select * into e from public.events where id = p_event for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if exists (select from public.ngos where id = e.ngo_id and owner_id = public.current_user_id()) then raise exception 'OWN_NGO'; end if;
  for r in select a.id, a.user_id, public.minutes_of(a.id) as had from public.applications a join public.attendance t on t.application_id = a.id
    where a.event_id = p_event and (p_application is null or a.id = p_application) and t.revoked_at is null
    order by a.user_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('hours:' || r.user_id, 0));
    if r.had > 0 then
      insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id)
      values (r.user_id, r.id, -r.had, 'revoked', (e.starts_at at time zone e.timezone)::date, public.current_user_id());
      perform auth.tell(r.user_id, p_event, 'revoked', e.starts_at);
      v_done := v_done + 1;
    end if;
    update public.attendance set revoked_at = now() where application_id = r.id;
  end loop;
  if v_done = 0 then raise exception 'NO_HOURS'; end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'attendance.revoke', e.ngo_id, p_event, concat_ws(': ', p_application::text, btrim(p_reason)));
  return v_done;
end $$;

-- For an admin who checks an event.
create function public.event_hours(p_event uuid)
returns table (id uuid, name text, status text, arrived_at timestamptz, left_at timestamptz, minutes int, revoked boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.id, u.name, a.status, t.arrived_at, t.left_at, public.minutes_of(a.id), t.revoked_at is not null
  from public.applications a join auth."user" u on u.id = a.user_id join public.attendance t on t.application_id = a.id
  where a.event_id = p_event and public.is_admin() and a.status in ('attended', 'no_show') order by u.name, a.id
$$;

create function public.give_feedback(p_event uuid, p_rating int, p_comment text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  insert into public.feedback (application_id, rating, comment)
  select a.id, p_rating, nullif(btrim(p_comment), '') from public.applications a join public.events e on e.id = a.event_id
  where a.event_id = p_event and a.user_id = public.current_user_id() and a.status = 'attended' and e.ends_at > now() - interval '30 days'
  on conflict do nothing;
  if not found then raise exception 'FEEDBACK_CLOSED'; end if;
end $$;

-- Without names, and in an order that says nothing about who wrote what.
create function public.event_feedback(p_event uuid) returns table (rating int, comment text)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select f.rating, f.comment from public.feedback f join public.applications a on a.id = f.application_id
  join public.events e on e.id = a.event_id join public.ngos n on n.id = e.ngo_id
  where a.event_id = p_event and ((n.owner_id = public.current_user_id() and n.status = 'verified') or public.is_admin())
  order by md5(f.application_id::text)
$$;

-- Anyone with the code may check it. The code cannot be guessed, and the volunteer decides who gets it.
create function public.check_certificate(p_code text)
returns table (name text, milestone int, title text, ngos text[], day date, minutes int, issued_at timestamptz, valid boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select u.name, c.milestone, e.title,
    array(select distinct n.legal_name from public.reward_ledger l join public.applications a on a.id = l.application_id
      join public.events v on v.id = a.event_id join public.ngos n on n.id = v.ngo_id
      where l.user_id = c.user_id and (c.application_id is null or a.id = c.application_id) and public.minutes_of(a.id) > 0 order by 1),
    (e.starts_at at time zone e.timezone)::date, m.total, c.issued_at,
    m.total > 0 and m.total >= coalesce(c.milestone, 0) * 60
  from public.certificates c join auth."user" u on u.id = c.user_id
  left join public.applications p on p.id = c.application_id left join public.events e on e.id = p.event_id
  cross join lateral (select coalesce(sum(l.minutes), 0)::int as total from public.reward_ledger l
    where l.user_id = c.user_id and (c.application_id is null or l.application_id = c.application_id)) m
  where c.code = p_code
$$;

drop function public.event_volunteers(uuid);
-- The people of one event, for the NGO that runs it. Phone numbers only for a confirmed
-- place, and nothing personal but the name and the times from 7 days after the event.
create function public.event_volunteers(p_event uuid)
returns table (id uuid, name text, status text, queued_at timestamptz, needs text, phone text, emergency_name text, emergency_phone text,
  arrived_at timestamptz, left_at timestamptz, absent boolean, minutes int, revoked boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.id, u.name, a.status, a.queued_at,
    case when e.ends_at > now() - interval '7 days' then a.needs end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.phone end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.emergency_name end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.emergency_phone end,
    t.arrived_at, t.left_at, coalesce(t.absent, false), public.minutes_of(a.id), t.revoked_at is not null
  from public.applications a
  join public.events e on e.id = a.event_id
  join public.ngos n on n.id = e.ngo_id
  join auth."user" u on u.id = a.user_id
  left join public.volunteer_private p on p.user_id = a.user_id and e.mode = 'in_person'
  left join public.attendance t on t.application_id = a.id
  where a.event_id = p_event and n.owner_id = public.current_user_id() and n.status = 'verified'
    and a.status in ('pending', 'confirmed', 'waitlisted', 'attended', 'no_show')
  order by a.queued_at, a.id
$$;

drop function public.my_events(uuid);
-- The events the signed-in person joined, or one of them. Place, link and coordinator
-- are left out unless the event is on, because an admin may have hidden it for a reason.
create function public.my_events(p_event uuid default null)
returns table (id uuid, title text, starts_at timestamptz, ends_at timestamptz, mode text, city text, ngo_name text, status text,
  state text, line int, venue text, coordinator_name text, coordinator_phone text, meeting_url text, minutes int, code text, rated boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.mode, case when s.state = 'on' then e.city end, n.legal_name, a.status, s.state,
    case when a.status = 'waitlisted' then (select count(*)::int from public.applications b
      where b.event_id = e.id and b.status = 'waitlisted' and (b.queued_at, b.id) <= (a.queued_at, a.id)) end,
    case when s.state = 'on' then e.venue end, p.coordinator_name, p.coordinator_phone, p.meeting_url,
    public.minutes_of(a.id), c.code, exists (select from public.feedback f where f.application_id = a.id)
  from public.applications a
  join public.events e on e.id = a.event_id
  join public.ngos n on n.id = e.ngo_id
  cross join lateral (select case when e.status = 'cancelled' then 'cancelled'
    when e.status = 'published' and n.status = 'verified' then 'on' else 'hidden' end as state) s
  left join public.event_private p on p.event_id = e.id and a.status in ('confirmed', 'attended', 'no_show') and s.state = 'on'
    and e.ends_at > now() - interval '7 days'
  left join public.certificates c on c.application_id = a.id
  where a.user_id = public.current_user_id() and (p_event is null or e.id = p_event)
  order by e.starts_at desc limit 100
$$;

grant execute on function public.event_volunteers(uuid), public.my_events(uuid), public.mark_attendance(uuid, timestamptz, timestamptz, boolean),
  public.submit_attendance(uuid), public.revoke_hours(uuid, uuid, text), public.event_hours(uuid), public.give_feedback(uuid, int, text),
  public.event_feedback(uuid), public.check_certificate(text) to volunteerhub_app;

create or replace function auth.queue_reminders() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  -- What someone wrote about their health is deleted, not only hidden, a week after the event.
  update public.applications a set needs = null from public.events e
  where e.id = a.event_id and a.needs is not null and e.ends_at < now() - interval '7 days';
  delete from auth.mail where tries >= 5 and next_try_at < now() - interval '7 days';
  -- The NGO hears an hour after the event, and once more a day before the list closes.
  with late as (
    update public.events e set attendance_reminded = case when e.ends_at < now() - interval '48 hours' then 2 else 1 end
    from public.ngos n
    where n.id = e.ngo_id and n.status = 'verified' and e.status = 'published'
      and e.ends_at > now() - interval '72 hours' and e.ends_at < now() - interval '1 hour'
      and e.attendance_reminded < case when e.ends_at < now() - interval '48 hours' then 2 else 1 end
      and exists (select from public.applications a where a.event_id = e.id and a.status = 'confirmed')
    returning n.owner_id, e.id, e.starts_at)
  select auth.tell(owner_id, id, 'attendance', starts_at) from late;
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
