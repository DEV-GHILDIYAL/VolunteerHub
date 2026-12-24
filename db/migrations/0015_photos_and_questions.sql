-- Photos of events that took place, questions of the NGO, skills, reports without an account, and names on certificates.

-- 1. A certificate keeps the name it was given to. Otherwise someone could change their name and pass it on.
alter table public.certificates add column name text;
update public.certificates c set name = u.name from auth."user" u where u.id = c.user_id;
alter table public.certificates alter column name set not null;
create function auth.name_certificate() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  select u.name into new.name from auth."user" u where u.id = new.user_id;
  return new;
end $$;
create trigger name_certificate before insert on public.certificates for each row execute function auth.name_certificate();

create or replace function public.check_certificate(p_code text)
returns table (name text, milestone int, title text, ngos text[], day date, minutes int, issued_at timestamptz, valid boolean,
  city text, event_id uuid, ngo_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select c.name, c.milestone, e.title,
    array(select distinct n.legal_name from public.reward_ledger l join public.applications a on a.id = l.application_id
      join public.events v on v.id = a.event_id join public.ngos n on n.id = v.ngo_id
      where l.user_id = c.user_id and (c.application_id is null or a.id = c.application_id) and public.minutes_of(a.id) > 0 order by 1),
    (e.starts_at at time zone e.timezone)::date, m.total, c.issued_at,
    m.total > 0 and m.total >= coalesce(c.milestone, 0) * 60,
    e.city, o.event_id, o.ngo_id
  from public.certificates c
  left join public.applications p on p.id = c.application_id left join public.events e on e.id = p.event_id
  left join lateral (select e.id as event_id, e.ngo_id where e.status = 'published' and public.ngo_is_verified(e.ngo_id)) o on true
  cross join lateral (select coalesce(sum(l.minutes), 0)::int as total from public.reward_ledger l
    where l.user_id = c.user_id and (c.application_id is null or l.application_id = c.application_id)) m
  where c.code = p_code
$$;

-- 2. Up to three questions of the NGO, and the skills that help. Skills only pick events for a person: the NGO does not see them.
alter table public.events add column questions text[] not null default '{}' check (cardinality(questions) <= 3 and char_length(array_to_string(questions, '')) <= 600),
  add column skills text[] not null default '{}' check (cardinality(skills) <= 5);
alter table public.volunteers add column skills text[] not null default '{}' check (cardinality(skills) <= 5);
-- Each question as it was asked, with its answer. Deleted with the support someone needs.
alter table public.applications add column answers jsonb check (octet_length(answers::text) <= 12000);

create or replace function public.save_event(p_id uuid, p jsonb, out id uuid, out tell text[])
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  n public.ngos;
  e public.events;
  v_private public.event_private;
  d record;
  v_asked jsonb;
  v_live jsonb;
  v_times boolean;
  v_move boolean;
  v_waits boolean := false;
begin
  -- The lock makes requests of one NGO wait for each other, so the limits hold.
  select * into n from public.ngos where owner_id = public.current_user_id() and status = 'verified' for update;
  if not found then raise exception 'NGO_NOT_VERIFIED'; end if;
  select * into d from jsonb_to_record(p) as x (title text, cause text, description text, work text,
    starts_at timestamptz, ends_at timestamptz, closes_at timestamptz, mode text, venue text, city text, state text, pin text,
    map_url text, capacity int, join_type text, minimum_age int, risks text, first_aid text, women_facilities text,
    languages text[], skills text[], questions text[], bring text, provided text, accessibility text,
    coordinator_name text, coordinator_phone text, meeting_url text, version int);
  d.questions := coalesce(d.questions, '{}');
  if d.starts_at <= now() or (p_id is null and d.closes_at <= now()) then raise exception 'EVENT_IN_PAST'; end if;
  if d.mode = 'online' and d.meeting_url is null then raise exception 'LINK_REQUIRED'; end if;

  if p_id is null then
    -- The log, because a deleted draft counts too.
    if not public.ngo_can_publish(n.id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if (select count(*) from public.audit_log a where a.ngo_id = n.id and a.action = 'event.create' and a.at > now() - interval '1 day')
      >= (case when public.ngo_is_new(n.id) then 5 else 50 end)
    then raise exception 'TOO_MANY_TODAY'; end if;
    insert into public.events as v (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state,
      pin, map_url, capacity, join_type, minimum_age, risks, first_aid, women_facilities, languages, skills, questions, bring, provided, accessibility)
    values (n.id, d.title, d.cause, d.description, d.work, d.starts_at, d.ends_at, d.closes_at, d.mode, d.venue, d.city, d.state,
      d.pin, d.map_url, d.capacity, d.join_type, d.minimum_age, d.risks, d.first_aid, d.women_facilities, d.languages, coalesce(d.skills, '{}'), coalesce(d.questions, '{}'), d.bring,
      d.provided, d.accessibility)
    returning v.id into save_event.id;
  else
    select * into e from public.events v where v.id = p_id and v.ngo_id = n.id for update;
    if not found or e.status not in ('draft', 'submitted', 'published') or (e.status = 'published' and e.starts_at <= now()) then
      raise exception 'EVENT_CLOSED';
    end if;
    if e.status = 'published' and not public.ngo_can_publish(n.id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if d.version is distinct from e.version then raise exception 'EVENT_CHANGED'; end if;
    id := p_id;
    select * into v_private from public.event_private where event_id = p_id;

    -- Otherwise a new NGO could get a harmless event approved and then rewrite it.
    if e.status = 'published' and public.ngo_is_new(n.id) then
      select jsonb_object_agg(k, to_jsonb(d) -> k), jsonb_object_agg(k, (to_jsonb(e) || jsonb_build_object('meeting_url', v_private.meeting_url)) -> k)
      into v_asked, v_live
      from unnest(array['title', 'description', 'work', 'mode', 'venue', 'city', 'state', 'pin', 'map_url', 'starts_at', 'ends_at',
        'risks', 'first_aid', 'women_facilities', 'bring', 'provided', 'accessibility', 'questions', 'meeting_url']) k;
      v_waits := v_asked <> v_live;
    end if;
    if v_waits then
      if d.mode <> e.mode and exists (select from public.applications a
        where a.event_id = p_id and a.status in ('pending', 'confirmed', 'waitlisted')) then raise exception 'MODE_LOCKED'; end if;
      v_times := (d.starts_at, d.ends_at) is distinct from (e.starts_at, e.ends_at);
      v_move := v_times or (d.venue, d.city, d.state, d.pin, d.meeting_url)
        is distinct from (e.venue, e.city, e.state, e.pin, v_private.meeting_url);
      -- The last time to join belongs to the start it was chosen for.
      v_asked := case when v_times then v_asked || jsonb_build_object('closes_at', d.closes_at) else v_asked - array['starts_at', 'ends_at'] end;
      update public.events v set cause = d.cause, capacity = d.capacity, join_type = d.join_type, minimum_age = d.minimum_age,
        languages = d.languages, skills = coalesce(d.skills, '{}'), closes_at = case when v_times then v.closes_at else d.closes_at end, version = v.version + 1
      where v.id = p_id;
      if v_move and not v_private.proposed_move then perform auth.tell_confirmed(p_id, 'moving', e.starts_at); end if;
      tell := array(select user_id from public.admins);
    else
      update public.events v set title = d.title, cause = d.cause, description = d.description, work = d.work,
        starts_at = d.starts_at, ends_at = d.ends_at, closes_at = d.closes_at, mode = d.mode, venue = d.venue, city = d.city,
        state = d.state, pin = d.pin, map_url = d.map_url, capacity = d.capacity, join_type = d.join_type,
        minimum_age = d.minimum_age, risks = d.risks, first_aid = d.first_aid, women_facilities = d.women_facilities,
        languages = d.languages, skills = coalesce(d.skills, '{}'), questions = d.questions, bring = d.bring, provided = d.provided, accessibility = d.accessibility, version = v.version + 1,
        -- An admin must decide about the text they read, not about a later one.
        sent_at = case when e.status = 'submitted' then clock_timestamp() else v.sent_at end
      where v.id = p_id;
    end if;
    if v_move is not true then delete from auth.mail m where m.event_id = p_id and m.kind = 'moving'; end if;
  end if;

  insert into public.event_private as v (event_id, coordinator_name, coordinator_phone, meeting_url)
  values (save_event.id, d.coordinator_name, d.coordinator_phone, d.meeting_url)
  on conflict (event_id) do update set coordinator_name = excluded.coordinator_name, coordinator_phone = excluded.coordinator_phone,
    meeting_url = case when v_waits then v.meeting_url else excluded.meeting_url end,
    proposed = case when v_waits then v_asked end, proposed_at = case when v_waits then clock_timestamp() end,
    proposed_move = v_waits and v_move, change_answer = null;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), case when p_id is null then 'event.create' else 'event.edit' end, n.id, save_event.id, d.title);
end $$;

create or replace function public.review_event(p_id uuid, p_sent_at timestamptz, p_decision text, p_reason text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  x public.events;
  v_private public.event_private;
  v_owner text;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into e from public.events where id = p_id for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select owner_id into v_owner from public.ngos where id = e.ngo_id;
  if v_owner = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  select * into v_private from public.event_private where event_id = p_id;
  if not coalesce((case e.status
    when 'submitted' then e.sent_at = p_sent_at and p_decision in ('approved', 'returned')
    when 'published' then p_decision = 'suspended' or (p_decision in ('approved', 'returned') and v_private.proposed_at = p_sent_at)
    when 'cancelled' then p_decision = 'suspended'
    when 'suspended' then p_decision = 'reinstated'
  end), false) then raise exception 'CHANGED'; end if;
  if p_decision in ('returned', 'suspended') and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;

  -- The change of an event that is online. The event itself stays online either way.
  if e.status = 'published' and p_decision = 'approved' then
    x := jsonb_populate_record(e, v_private.proposed);
    if (x.starts_at, x.ends_at) is distinct from (e.starts_at, e.ends_at) and exists (select from public.applications
      where event_id = p_id and status in ('attended', 'no_show')) then raise exception 'HOURS_GIVEN'; end if;
    -- An admin may read it late. Nobody could still come at a time that has passed, and an event
    -- that has started keeps its times, because people are there or have been.
    if (x.starts_at, x.ends_at) is distinct from (e.starts_at, e.ends_at) and least(x.starts_at, e.starts_at) <= now() then
      raise exception 'CHANGE_TOO_LATE';
    end if;
    update public.events set title = x.title, description = x.description, work = x.work, starts_at = x.starts_at, ends_at = x.ends_at,
      closes_at = x.closes_at, mode = x.mode, venue = x.venue, city = x.city, state = x.state, pin = x.pin, map_url = x.map_url,
      risks = x.risks, first_aid = x.first_aid, women_facilities = x.women_facilities, bring = x.bring, provided = x.provided,
      accessibility = x.accessibility, questions = x.questions, version = e.version + 1
    where id = p_id;
    update public.event_private set meeting_url = proposed ->> 'meeting_url', proposed_move = false where event_id = p_id;
    perform public.drop_change(p_id);
  elsif e.status = 'published' and p_decision = 'returned' then
    update public.event_private set change_answer = btrim(p_reason), proposed_at = null, proposed_move = false where event_id = p_id;
    delete from auth.mail where event_id = p_id and kind = 'moving';
  else
    if p_decision = 'approved' then
      if not public.ngo_can_publish(e.ngo_id) then raise exception 'NGO_NOT_VERIFIED'; end if;
      -- Not the last time to join: the NGO can still set a later one.
      if e.starts_at <= now() then raise exception 'EVENT_IN_PAST'; end if;
    end if;
    -- These name the event and lead to its page, which nobody can open now.
    if p_decision = 'suspended' then
      delete from auth.mail where event_id = p_id and kind in ('moving', 'kept', 'changed', 'contact', 'reminder', 'left', 'photos');
    end if;
    update public.events set
      status = case p_decision when 'returned' then 'draft' when 'suspended' then 'suspended'
        when 'reinstated' then coalesce(e.suspended_from, 'published') else 'published' end,
      suspended_from = case p_decision when 'suspended' then e.status end,
      suspended_at = case p_decision when 'suspended' then now() end,
      status_reason = case when p_decision in ('returned', 'suspended') then btrim(p_reason) end,
      published_at = case p_decision when 'approved' then now() else published_at end,
      approved_at = case p_decision when 'approved' then now() else approved_at end
    where id = p_id;
  end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), case when e.status = 'published' and p_decision <> 'suspended' then 'event.change_' else 'event.' end || p_decision,
    e.ngo_id, p_id, nullif(btrim(p_reason), ''));
  return v_owner;
end $$;

drop function public.join_event(uuid, text);
create function public.join_event(p_id uuid, p_needs text, p_answers jsonb default '[]') returns text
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
  -- The questions as they were on the form. The NGO may have changed them since.
  if array(select x.value ->> 'q' from jsonb_array_elements(p_answers) with ordinality x(value, n) order by n) <> e.questions then
    raise exception 'QUESTIONS_CHANGED';
  end if;
  if exists (select from jsonb_array_elements(p_answers) x where coalesce(btrim(x ->> 'a'), '') = '' or char_length(x ->> 'a') > 500) then
    raise exception 'ANSWERS_REQUIRED';
  end if;
  if auth.is_busy(v_user, e.id, e.starts_at, e.ends_at) then raise exception 'BUSY'; end if;

  -- A place can be free without anyone having left, as when an account was deleted. Those who wait go first.
  if e.confirmed_count < e.capacity then
    perform auth.fill_places(p_id);
    select * into e from public.events where id = p_id;
  end if;
  v_status := case when e.join_type = 'approval' then 'pending' when e.confirmed_count < e.capacity then 'confirmed' else 'waitlisted' end;
  insert into public.applications (event_id, user_id, status, needs, answers, confirmed_at)
  values (p_id, v_user, v_status, nullif(btrim(p_needs), ''), nullif(p_answers, '[]'), case when v_status = 'confirmed' then now() end)
  on conflict (event_id, user_id) do update set status = excluded.status, needs = excluded.needs, answers = excluded.answers,
    confirmed_at = excluded.confirmed_at, queued_at = clock_timestamp(), reminded = 0;
  perform auth.tell(v_user, p_id, v_status, e.starts_at);
  -- At most one email an hour, however many people ask.
  if v_status = 'pending' and coalesce(e.told_ngo_at, '-infinity') < now() - interval '1 hour' then
    update public.events set told_ngo_at = now() where id = p_id;
    perform auth.tell(v_owner, p_id, 'applied', e.starts_at);
  end if;
  return v_status;
end $$;

create or replace function public.leave_event(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_starts_at timestamptz;
begin
  select starts_at into v_starts_at from public.events where id = p_id and starts_at > now() for update;
  if not found then raise exception 'LEAVE_CLOSED'; end if;
  update public.applications set status = 'withdrawn', needs = null, answers = null, confirmed_at = null
  where event_id = p_id and user_id = public.current_user_id() and status in ('pending', 'confirmed', 'waitlisted');
  if not found then return; end if;
  delete from auth.mail where event_id = p_id and user_id = public.current_user_id();
  -- Not for a hidden event: the title may be the reason.
  perform auth.tell(public.current_user_id(), p_id, 'left', v_starts_at) from public.events e
  where e.id = p_id and e.status = 'published' and public.ngo_is_verified(e.ngo_id);
  perform auth.fill_places(p_id);
end $$;

create or replace function auth.leave_everything(p_user text) returns void
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_event uuid;
begin
  for v_event in select e.id from public.events e join public.applications a on a.event_id = e.id
    where a.user_id = p_user and a.status in ('pending', 'confirmed', 'waitlisted') and e.starts_at > now() order by e.id
  loop
    perform from public.events where id = v_event for update;
    update public.applications set status = 'withdrawn', needs = null, answers = null, confirmed_at = null where event_id = v_event and user_id = p_user;
    perform auth.fill_places(v_event);
  end loop;
  delete from auth.mail where user_id = p_user;
end $$;

drop function public.event_volunteers(uuid);
create function public.event_volunteers(p_event uuid)
returns table (id uuid, name text, status text, queued_at timestamptz, needs text, answers jsonb, phone text, emergency_name text, emergency_phone text,
  arrived_at timestamptz, left_at timestamptz, absent boolean, minutes int, revoked boolean, version int)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.id, u.name, a.status, a.queued_at,
    case when e.ends_at > now() - interval '7 days' then a.needs end,
    case when e.ends_at > now() - interval '7 days' then a.answers end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.phone end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.emergency_name end,
    case when a.status in ('confirmed', 'attended', 'no_show') and e.ends_at > now() - interval '7 days' then p.emergency_phone end,
    t.arrived_at, t.left_at, coalesce(t.absent, false), public.minutes_of(a.id), t.revoked_at is not null, coalesce(t.version, 0)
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

create or replace function auth.queue_reminders() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  -- What someone wrote about their health is deleted, not only hidden, a week after the event.
  update public.applications a set needs = null, answers = null from public.events e
  where e.id = a.event_id and (a.needs is not null or a.answers is not null) and e.ends_at < now() - interval '7 days';
  delete from auth.mail where tries >= 5 and next_try_at < now() - interval '7 days';
  -- Nobody waits for ever: whoever has no place at the start gets none.
  with unanswered as (
    update public.applications a set status = 'rejected' from public.events e
    where e.id = a.event_id and a.status in ('pending', 'waitlisted') and e.starts_at <= now()
    returning a.user_id, e.id, e.starts_at, e.status = 'published' and e.ends_at > now() and public.ngo_is_verified(e.ngo_id) as is_on)
  select auth.tell(user_id, id, 'no_answer', starts_at) from unanswered where is_on;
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

-- 3. Photos of an event that took place. Private for the NGO and those who came. An admin checks each one before it is public.
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- 'asked': the NGO wants it public. 'hidden': someone asked us to take it down, and an admin has not looked yet.
  state text not null default 'private' check (state in ('private', 'asked', 'public', 'hidden')),
  hidden_from text check (hidden_from in ('private', 'asked', 'public')),
  -- An admin looked at a request to remove it, and put it back.
  cleared boolean not null default false,
  -- Why it did not become public.
  answer text check (char_length(answer) <= 500),
  data bytea not null check (length(data) <= 1500000 and substring(data from 1 for 3) = '\xffd8ff'::bytea),
  small bytea not null check (length(small) <= 500000 and substring(small from 1 for 3) = '\xffd8ff'::bytea),
  created_at timestamptz not null default clock_timestamp(),
  check ((state = 'hidden') = (hidden_from is not null))
);
alter table public.photos alter column data set storage external, alter column small set storage external;
create index on public.photos (event_id, created_at);
create index on public.photos (created_at) where state in ('asked', 'hidden');
alter table public.events add column photos_told boolean not null default false;
alter table public.photos enable row level security;
create policy "everyone sees public ones" on public.photos for select to volunteerhub_app
  using (state = 'public' and exists (select from public.events e where e.id = event_id and e.status = 'published' and public.ngo_is_verified(e.ngo_id)));
create policy "who came sees all" on public.photos for select to volunteerhub_app
  using (state <> 'hidden' and exists (select from public.events e join public.applications a on a.event_id = e.id
    where e.id = photos.event_id and e.status = 'published' and public.ngo_is_verified(e.ngo_id)
      and a.user_id = public.current_user_id() and a.status = 'attended'));
create policy "owner and admin" on public.photos for select to volunteerhub_app
  using ((select public.is_admin()) or exists (select from public.events e join public.ngos n on n.id = e.ngo_id
    where e.id = photos.event_id and n.owner_id = public.current_user_id()));
grant select on public.photos to volunteerhub_app;
create trigger paused_upload before insert on public.photos for each row execute function auth.stop_if_paused('upload');

-- Whoever is recorded after the photos came hears about them too.
create or replace function auth.after_attended() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.events set took_place = true where id = new.event_id and not took_place;
  if old.status is distinct from 'attended' and exists (select from public.photos where event_id = new.event_id and state <> 'hidden') then
    update public.events set photos_told = true where id = new.event_id and not photos_told;
    perform auth.tell(new.user_id, new.event_id, 'photos', starts_at) from public.events where id = new.event_id;
  end if;
  return null;
end $$;

-- No email about photos that are gone.
create function auth.after_photo_gone() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if not exists (select from public.photos where event_id = old.event_id and state <> 'hidden') then
    delete from auth.mail where event_id = old.event_id and kind = 'photos';
    if found then update public.events set photos_told = false where id = old.event_id; end if;
  end if;
  return null;
end $$;
create trigger after_photo_gone after delete or update of state on public.photos for each row execute function auth.after_photo_gone();

create function public.save_photo(p_event uuid, p_data bytea, p_small bytea) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
begin
  select v.* into e from public.events v join public.ngos n on n.id = v.ngo_id
  where v.id = p_event and n.owner_id = public.current_user_id() and n.status = 'verified' and v.status = 'published'
    and v.starts_at <= now() and v.ends_at > now() - interval '60 days' for update of v;
  if not found then raise exception 'PHOTOS_CLOSED'; end if;
  if (select count(*) from public.photos where event_id = p_event) >= 50 then raise exception 'TOO_MANY_PHOTOS'; end if;
  if pg_total_relation_size('public.photos') > 4294967296 then raise exception 'STORAGE_FULL'; end if;
  insert into public.photos (event_id, data, small) values (p_event, p_data, p_small);
  -- One email for each event, an hour after the first photo, so that the rest can follow.
  if not e.photos_told and exists (select from public.applications where event_id = p_event and status = 'attended') then
    update public.events set photos_told = true where id = p_event;
    perform auth.tell(user_id, p_event, 'photos', e.starts_at) from public.applications where event_id = p_event and status = 'attended';
    update auth.mail set next_try_at = now() + interval '1 hour' where event_id = p_event and kind = 'photos';
  end if;
end $$;

-- The photo, if it belongs to an NGO of this person and nobody asked us to look at it.
create function public.own_photo(p_id uuid) returns public.photos
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  p public.photos;
begin
  select f.* into p from public.photos f join public.events e on e.id = f.event_id join public.ngos n on n.id = e.ngo_id
  where f.id = p_id and n.owner_id = public.current_user_id() and f.state <> 'hidden' for update of f, e;
  if not found then raise exception 'CHANGED'; end if;
  return p;
end $$;

create function public.remove_photo(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  p public.photos := public.own_photo(p_id);
begin
  delete from public.photos where id = p.id;
  insert into public.audit_log (actor_id, action, event_id) values (public.current_user_id(), 'photo.remove', p.event_id);
end $$;

-- Asks for a photo to be public, or takes that back. Returns the admins to tell.
create function public.ask_public(p_id uuid, p_on boolean) returns text[]
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  p public.photos := public.own_photo(p_id);
begin
  if p_on = (p.state <> 'private') then raise exception 'CHANGED'; end if;
  if p_on and (select count(*) from public.photos where event_id = p.event_id and coalesce(hidden_from, state) in ('asked', 'public')) >= 5 then
    raise exception 'TOO_MANY_PUBLIC';
  end if;
  update public.photos set state = case when p_on then 'asked' else 'private' end, answer = null where id = p.id;
  return case when p_on then array(select user_id from public.admins) end;
end $$;

-- Returns the owner of the NGO.
create function public.review_photo(p_id uuid, p_decision text, p_reason text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  p public.photos;
  v_owner text;
  v_ngo uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into p from public.photos where id = p_id for update;
  if not found then raise exception 'CHANGED'; end if;
  select n.owner_id, n.id into v_owner, v_ngo from public.events e join public.ngos n on n.id = e.ngo_id where e.id = p.event_id;
  if v_owner = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  if not coalesce((case p_decision when 'public' then p.state = 'asked' when 'private' then p.state in ('asked', 'public')
    when 'restore' then p.state = 'hidden' when 'delete' then true end), false) then raise exception 'CHANGED'; end if;
  if p_decision in ('private', 'delete') and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_decision = 'delete' then delete from public.photos where id = p_id;
  else
    update public.photos set state = case p_decision when 'restore' then hidden_from else p_decision end, hidden_from = null, cleared = p_decision = 'restore' or (cleared and p_decision <> 'public'),
      answer = case p_decision when 'private' then btrim(p_reason) when 'restore' then answer end where id = p_id;
  end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'photo.' || p_decision, v_ngo, p.event_id, nullif(btrim(p_reason), ''));
  return v_owner;
end $$;

-- 4. Reports, also about a photo and from people without an account.
alter table public.reports drop constraint reports_kind_check,
  add constraint reports_kind_check check (kind in ('child_safety', 'harassment', 'unsafe', 'photo', 'fake', 'money', 'discrimination', 'attendance', 'other')),
  add column guest boolean not null default false,
  -- Only admins see it, and it is deleted 90 days after the answer.
  add column photo_id uuid references public.photos (id) on delete set null,
  add column guest_email text check (char_length(guest_email) <= 254);
drop function public.file_report(text, uuid, uuid, uuid, text);
create function auth.add_report(v_user text, p_kind text, p_event uuid, p_ngo uuid, p_application uuid, p_photo uuid, p_details text, p_email text) returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_about text := 'VolunteerHub';
  v_person text;
  r public.reports;
begin
  if num_nonnulls(p_event, p_ngo, p_application, p_photo) > 1 then raise exception 'CHANGED'; end if;
  -- Reports about safety are never stopped by the normal limit.
  if (select count(*) from public.reports where case when v_user is null then guest and (kind = 'photo') = (p_kind = 'photo') else reporter_id = v_user end
      and created_at > now() - interval '1 day')
    -- Requests from parents have their own count, so that other reports cannot use it up.
    >= (case when public.is_urgent(p_kind) or (v_user is null and p_kind = 'photo') then 100 else 20 end) * (case when v_user is null then 20 else 1 end) then raise exception 'TOO_MANY_REPORTS'; end if;

  -- Many about one photo must not use up the way for the others.
  -- A photo that anyone can still take off the site is never held back by this.
  if v_user is null and p_kind = 'photo' and exists (select from public.photos where id = p_photo and (state = 'hidden' or cleared)) and (select count(*) from public.reports where photo_id = p_photo and guest and kind = 'photo' and created_at > now() - interval '1 day') >= 20 then
    raise exception 'TOO_MANY_REPORTS';
  end if;

  if p_event is not null then
    -- Someone who joined can report an event that has disappeared since.
    select e.title into v_about from public.events e where e.id = p_event and (
      (e.status in ('published', 'cancelled') and e.published_at is not null and public.ngo_is_verified(e.ngo_id))
      or exists (select from public.applications a where a.event_id = e.id and a.user_id = v_user));
    if not found then raise exception 'REPORT_TARGET_GONE'; end if;
  elsif p_ngo is not null then
    select legal_name into v_about from public.ngos where id = p_ngo and status = 'verified';
    if not found then raise exception 'REPORT_TARGET_GONE'; end if;
  elsif p_application is not null then
    select a.user_id, a.event_id, u.name into v_person, p_event, v_about
    from public.applications a join public.events e on e.id = a.event_id join public.ngos n on n.id = e.ngo_id
      join auth."user" u on u.id = a.user_id
    where a.id = p_application and n.owner_id = v_user;
    if not found then raise exception 'REPORT_TARGET_GONE'; end if;
  elsif p_photo is not null then
    select p.event_id, 'A photo of ' || e.title into p_event, v_about from public.photos p join public.events e on e.id = p.event_id
    where p.id = p_photo and e.status = 'published' and public.ngo_is_verified(e.ngo_id) and (p.state in ('public', 'hidden')
      or exists (select from public.applications a where a.event_id = e.id and a.user_id = v_user and a.status = 'attended')) for update of p;
    if not found then raise exception 'REPORT_TARGET_GONE'; end if;
    -- Off the site at once, for whoever asks. An admin looks at it afterwards. Once an admin has put it back,
    -- a stranger cannot hide it again, but someone who was there can, and so can anyone who sees a danger.
    update public.photos set state = 'hidden', hidden_from = state where id = p_photo and state <> 'hidden'
      and (not cleared or public.is_urgent(p_kind) or exists (select from public.applications a where a.event_id = p_event and a.user_id = v_user and a.status = 'attended'));
  end if;
  if (p_kind = 'photo') and p_photo is null then raise exception 'REPORT_TARGET_GONE'; end if;
  if p_kind = 'attendance' and not exists (
    select from public.applications a join public.events e on e.id = a.event_id
    where e.id = p_event and a.user_id = v_user and a.status in ('confirmed', 'attended', 'no_show')
      and now() between e.ends_at and e.ends_at + interval '14 days') then raise exception 'ATTENDANCE_REPORT_CLOSED'; end if;

  insert into public.reports (reporter_id, kind, event_id, ngo_id, person_id, on_person, about, details, guest, guest_email, photo_id)
  values (v_user, p_kind, p_event, p_ngo, v_person, v_person is not null, v_about, btrim(p_details), v_user is null, p_email, p_photo) returning * into r;
  perform auth.tell(user_id, r.id, case when public.is_urgent(p_kind) then 'urgent_report' else 'report' end, now()) from public.admins;
  return r.reference;
end $$;

create function public.file_report(p_kind text, p_event uuid, p_ngo uuid, p_application uuid, p_details text, p_photo uuid default null) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if not exists (select from auth."user" where id = public.current_user_id()) then raise exception 'NOT_ALLOWED'; end if;
  return auth.add_report(public.current_user_id(), p_kind, p_event, p_ngo, p_application, p_photo, p_details, null);
end $$;
-- For the login role only: the server counts how many come from one internet address.
create function auth.file_guest_report(p_kind text, p_event uuid, p_ngo uuid, p_photo uuid, p_details text, p_email text) returns text
language sql security definer
set search_path = pg_catalog, pg_temp
as $$ select auth.add_report(null, p_kind, p_event, p_ngo, null, p_photo, p_details, nullif(btrim(p_email), '')) $$;

create or replace function public.all_reports(p_open boolean)
returns table (id uuid, reference text, kind text, urgent boolean, event_id uuid, ngo_id uuid, about text, details text, created_at timestamptz,
  answer text, closed_at timestamptz, reporter text, is_person boolean, suspended boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select r.id, r.reference, r.kind, public.is_urgent(r.kind), r.event_id, r.ngo_id, r.about, r.details, r.created_at, r.answer, r.closed_at,
    coalesce(u.name, case when r.guest then 'someone without an account' || coalesce(' (' || r.guest_email || ')', '') end), r.person_id is not null, p."suspendedAt" is not null
  from public.reports r left join auth."user" u on u.id = r.reporter_id left join auth."user" p on p.id = r.person_id
  where public.is_admin() and (r.closed_at is null) = p_open
  order by case when p_open then public.is_urgent(r.kind) end desc, case when p_open then r.created_at end, r.closed_at desc
  limit 100
$$;

-- 5. What we keep, give out and delete.
create or replace function public.my_data() returns jsonb
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'account', jsonb_build_object('name', u.name, 'email', u.email, 'date_of_birth', u."dateOfBirth", 'created_at', u."createdAt",
      'terms_accepted_at', u."termsAcceptedAt", 'two_factor_login', u."twoFactorEnabled"),
    'logins', (select coalesce(jsonb_agg(jsonb_build_object('at', s."createdAt", 'internet_address', s."ipAddress", 'browser', s."userAgent")
      order by s."createdAt"), '[]') from auth.session s where s."userId" = u.id),
    'likes', (select to_jsonb(v) - 'user_id' from public.volunteers v where v.user_id = u.id),
    'contacts', (select to_jsonb(v) - 'user_id' from public.volunteer_private v where v.user_id = u.id),
    'events_joined', (select coalesce(jsonb_agg(jsonb_build_object('event', e.title, 'ngo', n.legal_name, 'starts_at', e.starts_at,
        'status', a.status, 'support_needed', a.needs, 'answers', a.answers, 'joined_at', a.created_at, 'arrived_at', t.arrived_at, 'left_at', t.left_at,
        'minutes', public.minutes_of(a.id), 'rating', f.rating, 'feedback', f.comment) order by e.starts_at), '[]')
      from public.applications a join public.events e on e.id = a.event_id join public.ngos n on n.id = e.ngo_id
      left join public.attendance t on t.application_id = a.id left join public.feedback f on f.application_id = a.id where a.user_id = u.id),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('day', l.day, 'minutes', l.minutes, 'reason', l.reason) order by l.id), '[]')
      from public.reward_ledger l where l.user_id = u.id),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'hours_reached', c.milestone, 'issued_at', c.issued_at)
      order by c.issued_at), '[]') from public.certificates c where c.user_id = u.id),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('reference', r.reference, 'kind', r.kind, 'about', r.about, 'details', r.details,
      'created_at', r.created_at, 'answer', r.answer) order by r.created_at), '[]') from public.reports r where r.reporter_id = u.id),
    'ngo', (select to_jsonb(n) - 'owner_id' - 'registration_key' - 'darpan_key' - 'suspended_from' from public.ngos n where n.owner_id = u.id))
  from auth."user" u where u.id = public.current_user_id()
$$;

create or replace function auth.delete_account(p_user text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
  v_banned boolean;
begin
  if exists (select from public.admins where user_id = p_user) then raise exception 'ADMIN_ACCOUNT'; end if;
  select id, status = 'suspended' into v_ngo, v_banned from public.ngos where owner_id = p_user for update;
  if exists (select from public.events where ngo_id = v_ngo and status in ('submitted', 'published', 'suspended') and ends_at > now()) then
    raise exception 'EVENTS_COMING';
  end if;
  if exists (select from public.events e join public.applications a on a.event_id = e.id
    where e.ngo_id = v_ngo and e.status = 'published' and a.status = 'confirmed' and e.ends_at > now() - interval '72 hours') then
    raise exception 'LIST_OPEN';
  end if;
  -- An admin may have to report it to the police, so it cannot go before someone has looked.
  if exists (select from public.photos p join public.events e on e.id = p.event_id where e.ngo_id = v_ngo and p.state = 'hidden') then
    raise exception 'PHOTO_HIDDEN';
  end if;
  perform auth.leave_everything(p_user);
  update public.reports set about = 'A deleted account' where person_id = p_user and closed_at is not null;
  if v_banned is not true
    and not exists (select from public.events e join public.applications a on a.event_id = e.id where e.ngo_id = v_ngo) then
    delete from auth."user" where id = p_user;
    return;
  end if;

  delete from public.applications where user_id = p_user;
  delete from public.certificates where user_id = p_user;
  delete from public.volunteers where user_id = p_user;
  delete from public.volunteer_private where user_id = p_user;
  delete from public.ngo_documents where ngo_id = v_ngo;
  delete from public.pictures where ngo_id = v_ngo;
  delete from public.photos where event_id in (select id from public.events where ngo_id = v_ngo);
  delete from public.event_private where event_id in (select id from public.events where ngo_id = v_ngo);
  delete from public.events where ngo_id = v_ngo and status = 'draft' and not exists (select from public.applications where event_id = events.id);
  update public.ngo_reviews set notes = null where ngo_id = v_ngo;
  update public.reports set reporter_id = null where reporter_id = p_user;
  update public.reports set person_id = null where person_id = p_user;
  -- Not "verified" before, so the NGO can register again with another account. One that was
  -- suspended cannot: its number stays taken, or deleting the account would end the suspension.
  update public.ngos set status = 'suspended', suspended_from = case when v_banned then suspended_from else 'rejected' end,
    status_reason = case when v_banned then status_reason else 'The account was deleted.' end, address = 'Deleted',
    contact_name = null, contact_role = null, contact_phone = null, complaints_name = null, complaints_email = null where id = v_ngo;
  delete from auth.session where "userId" = p_user;
  delete from auth.account where "userId" = p_user;
  delete from auth."twoFactor" where "userId" = p_user;
  delete from auth.verification where value = p_user;
  update auth."user" set name = 'Deleted account', email = lower(p_user) || '@deleted.invalid', "emailVerified" = false, image = null,
    "dateOfBirth" = '1900-01-01', "twoFactorEnabled" = false, "suspendedAt" = now() where id = p_user;
end $$;

create or replace function auth.clean_up() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  delete from auth.session where "expiresAt" < now();
  delete from auth.verification where "expiresAt" < now() - interval '1 day';
  delete from auth."user" u where not u."emailVerified" and u."createdAt" < now() - interval '30 days' and u.email not like '%@deleted.invalid'
    and not exists (select from public.ngos n where n.owner_id = u.id);
  delete from public.ngo_documents d using public.ngos n where n.id = d.ngo_id and (
    (n.submitted_at is null and d.uploaded_at < now() - interval '30 days')
    or (n.status = 'rejected' and not exists (select from public.ngo_reviews r where r.ngo_id = n.id and r.created_at > now() - interval '90 days')));
  -- Those who came had half a year to look at the photos. Public ones stay.
  delete from public.photos p using public.events e where e.id = p.event_id and p.state in ('private', 'asked') and e.ends_at < now() - interval '180 days';
  update public.reports set guest_email = null where guest_email is not null and closed_at < now() - interval '90 days';
$$;

revoke execute on function public.own_photo(uuid) from public;
grant execute on function public.join_event(uuid, text, jsonb), public.event_volunteers(uuid), public.save_photo(uuid, bytea, bytea), public.remove_photo(uuid),
  public.ask_public(uuid, boolean), public.review_photo(uuid, text, text), public.file_report(text, uuid, uuid, uuid, text, uuid) to volunteerhub_app;
revoke execute on all functions in schema auth from public;
grant execute on function auth.file_guest_report(text, uuid, uuid, uuid, text, text) to volunteerhub_auth;
