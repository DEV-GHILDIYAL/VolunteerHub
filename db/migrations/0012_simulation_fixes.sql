-- Fixes from the first round of simulated users.

alter table public.attendance add column version int not null default 1;
alter table public.events add column version int not null default 1;
-- A change of a new NGO waits here while the approved event stays online. Apart from the event,
-- because only the owner and admins may read a text or a link that nobody has checked.
alter table public.event_private
  add column proposed jsonb,
  -- Empty after an admin returned the change, which keeps the text for the NGO.
  add column proposed_at timestamptz,
  add column proposed_move boolean not null default false,
  add column change_answer text check (char_length(change_answer) <= 1000);
create index on public.applications (event_id) where status in ('pending', 'waitlisted');

-- Emails that often come several times in a row wait ten minutes and go out once. Close to the event they go at once.
create or replace function auth.tell(p_user text, p_event uuid, p_kind text, p_starts_at timestamptz) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into auth.mail as m (user_id, event_id, kind, starts_at, next_try_at) values (p_user, p_event, p_kind, p_starts_at,
    case when p_kind in ('changed', 'contact', 'moving') and p_starts_at > now() + interval '3 hours' then now() + interval '10 minutes' else now() end)
  on conflict (user_id, event_id, kind) do update
    set starts_at = excluded.starts_at, created_at = now(), tries = 0,
      next_try_at = case when m.tries = 0 then least(m.next_try_at, excluded.next_try_at) else excluded.next_try_at end
$$;

create function auth.tell_confirmed(p_event uuid, p_kind text, p_starts_at timestamptz) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  select auth.tell(user_id, p_event, p_kind, p_starts_at) from public.applications
  where event_id = p_event and status = 'confirmed' order by queued_at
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
  -- Ending a running event early is no news for the people who are there.
  if (new.starts_at, new.mode, new.venue, new.city, new.state, new.pin)
    is distinct from (old.starts_at, old.mode, old.venue, old.city, old.state, old.pin)
    or (new.ends_at <> old.ends_at and old.starts_at > now()) then
    new.moved := true;
    update public.applications set reminded = 0 where event_id = new.id and reminded > 0;
  end if;
  if new.status = 'published' and new.moved then
    if new.ends_at > now() then perform auth.tell_volunteers(new.id, 'changed', new.starts_at); end if;
    new.moved := false;
  end if;
  return new;
end $$;

create or replace function auth.after_event_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_asked text[];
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
  -- Where nobody has to be accepted any more, those who asked first stand first in line.
  if new.status = 'published' and new.join_type = 'instant' and new.starts_at > now() then
    with asked as (update public.applications set status = 'waitlisted' where event_id = new.id and status = 'pending' returning user_id)
    select array_agg(user_id) into v_asked from asked;
  end if;
  perform auth.fill_places(new.id);
  perform auth.tell(user_id, new.id, 'waitlisted', new.starts_at) from public.applications
  where event_id = new.id and status = 'waitlisted' and user_id = any(v_asked);
  return null;
end $$;

create function auth.after_contact_change() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform auth.tell_confirmed(e.id, 'contact', e.starts_at) from public.events e
  where e.id = new.event_id and e.status = 'published' and e.ends_at > now();
  return null;
end $$;
create trigger after_contact_change after update on public.event_private for each row
when ((old.meeting_url, old.coordinator_phone) is distinct from (new.meeting_url, new.coordinator_phone))
execute function auth.after_contact_change();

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
    languages text[], bring text, provided text, accessibility text,
    coordinator_name text, coordinator_phone text, meeting_url text, version int);
  if d.starts_at <= now() or (p_id is null and d.closes_at <= now()) then raise exception 'EVENT_IN_PAST'; end if;
  if d.mode = 'online' and d.meeting_url is null then raise exception 'LINK_REQUIRED'; end if;

  if p_id is null then
    -- The log, because a deleted draft counts too.
    if not public.ngo_can_publish(n.id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if (select count(*) from public.audit_log a where a.ngo_id = n.id and a.action = 'event.create' and a.at > now() - interval '1 day')
      >= (case when public.ngo_is_new(n.id) then 5 else 50 end)
    then raise exception 'TOO_MANY_TODAY'; end if;
    insert into public.events as v (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state,
      pin, map_url, capacity, join_type, minimum_age, risks, first_aid, women_facilities, languages, bring, provided, accessibility)
    values (n.id, d.title, d.cause, d.description, d.work, d.starts_at, d.ends_at, d.closes_at, d.mode, d.venue, d.city, d.state,
      d.pin, d.map_url, d.capacity, d.join_type, d.minimum_age, d.risks, d.first_aid, d.women_facilities, d.languages, d.bring,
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
        'risks', 'first_aid', 'women_facilities', 'bring', 'provided', 'accessibility', 'meeting_url']) k;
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
        languages = d.languages, closes_at = case when v_times then v.closes_at else d.closes_at end, version = v.version + 1
      where v.id = p_id;
      if v_move and not v_private.proposed_move then perform auth.tell_confirmed(p_id, 'moving', e.starts_at); end if;
      tell := array(select user_id from public.admins);
    else
      update public.events v set title = d.title, cause = d.cause, description = d.description, work = d.work,
        starts_at = d.starts_at, ends_at = d.ends_at, closes_at = d.closes_at, mode = d.mode, venue = d.venue, city = d.city,
        state = d.state, pin = d.pin, map_url = d.map_url, capacity = d.capacity, join_type = d.join_type,
        minimum_age = d.minimum_age, risks = d.risks, first_aid = d.first_aid, women_facilities = d.women_facilities,
        languages = d.languages, bring = d.bring, provided = d.provided, accessibility = d.accessibility, version = v.version + 1,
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

-- Used inside the functions below only.
create function public.drop_change(p_event uuid) returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  update public.event_private set proposed = null, proposed_at = null, proposed_move = false, change_answer = null
  where event_id = p_event and (proposed is not null or change_answer is not null);
  delete from auth.mail where event_id = p_event and kind = 'moving'
$$;

create or replace function public.cancel_event(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'CANCEL_REASON_REQUIRED'; end if;
  select v.* into e from public.events v join public.ngos n on n.id = v.ngo_id
  where v.id = p_id and n.owner_id = public.current_user_id() and v.status in ('submitted', 'published') and v.ends_at > now() for update of v;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  -- Cancelling would throw away the attendance of everyone who came.
  if e.status = 'published' and e.starts_at <= now() then raise exception 'EVENT_STARTED'; end if;
  update public.events set status = 'cancelled', status_reason = btrim(p_reason),
    -- An admin has not read the reason of a new NGO, so visitors do not see it.
    reason_public = not public.ngo_is_new(e.ngo_id)
  where id = p_id;
  perform public.drop_change(p_id);
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'event.cancel', e.ngo_id, p_id, btrim(p_reason));
end $$;

-- For an event that stops before its planned end. The attendance list stays open.
create function public.end_event(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
begin
  update public.events e set ends_at = now(), version = e.version + 1 from public.ngos n
  where e.id = p_id and n.id = e.ngo_id and n.owner_id = public.current_user_id() and n.status = 'verified'
    and e.status = 'published' and e.starts_at < now() and e.ends_at > now()
  returning n.id into v_ngo;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  perform public.drop_change(p_id);
  insert into public.audit_log (actor_id, action, ngo_id, event_id) values (public.current_user_id(), 'event.end', v_ngo, p_id);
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
    update public.events set title = x.title, description = x.description, work = x.work, starts_at = x.starts_at, ends_at = x.ends_at,
      closes_at = x.closes_at, mode = x.mode, venue = x.venue, city = x.city, state = x.state, pin = x.pin, map_url = x.map_url,
      risks = x.risks, first_aid = x.first_aid, women_facilities = x.women_facilities, bring = x.bring, provided = x.provided,
      accessibility = x.accessibility, version = e.version + 1
    where id = p_id;
    update public.event_private set meeting_url = proposed ->> 'meeting_url' where event_id = p_id;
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

-- An NGO cannot close its own open lists, or send away volunteers just before an event.
create or replace function public.reopen_ngo() returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
begin
  if exists (select from public.events e join public.ngos n on n.id = e.ngo_id
    where n.owner_id = public.current_user_id() and n.status = 'verified' and e.status = 'published'
      and e.starts_at <= now() + interval '7 days' and greatest(e.ends_at + interval '72 hours', e.reopened_until) > now()
      and exists (select from public.applications a where a.event_id = e.id and a.status = 'confirmed')) then
    raise exception 'LISTS_OPEN';
  end if;
  update public.ngos set status = 'draft', appealed = appealed or status = 'rejected'
  where owner_id = public.current_user_id() and (status = 'verified' or (status = 'rejected' and not appealed))
  returning id into v_ngo;
  if not found then raise exception 'NOT_OPEN'; end if;
  insert into public.audit_log (actor_id, action, ngo_id) values (public.current_user_id(), 'ngo.reopen', v_ngo);
end $$;

drop function public.mark_attendance(uuid, timestamptz, timestamptz, boolean);
-- Writes down one person. No times and not absent clears what was written. The caller says which version
-- it changes, so two phones cannot overwrite each other. Returns the new version, 0 for nothing written yet.
create function public.mark_attendance(p_application uuid, p_arrived_at timestamptz, p_left_at timestamptz, p_absent boolean, p_version int) returns int
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  a public.applications;
  t public.attendance;
  v_version int;
begin
  e := public.open_attendance((select event_id from public.applications where id = p_application));
  select * into a from public.applications where id = p_application;
  if a.status not in ('confirmed', 'attended', 'no_show') then raise exception 'CHANGED'; end if;
  select * into t from public.attendance where application_id = p_application;
  if t.revoked_at is not null then raise exception 'HOURS_REVOKED'; end if;
  v_version := coalesce(t.version, 0);
  if p_version is null then raise exception 'ROW_CHANGED'; end if;
  -- The answer to an earlier save was lost, and the phone sends it again.
  if (t.arrived_at, t.left_at, coalesce(t.absent, false)) is not distinct from (p_arrived_at, p_left_at, p_absent) then return v_version; end if;
  if v_version <> p_version then raise exception 'ROW_CHANGED'; end if;
  if p_absent and p_arrived_at is not null or p_left_at is not null and (p_arrived_at is null or p_left_at <= p_arrived_at) then
    raise exception 'WRONG_TIMES';
  end if;
  if p_arrived_at < e.starts_at - interval '1 hour' or p_arrived_at >= e.ends_at or p_left_at > e.ends_at + interval '1 hour'
    or greatest(p_arrived_at, p_left_at) > now() + interval '1 minute' then
    raise exception 'OUTSIDE_EVENT';
  end if;
  -- Nobody is at two places at once.
  perform pg_advisory_xact_lock(hashtextextended('hours:' || a.user_id, 0));
  if exists (select from public.attendance o join public.applications b on b.id = o.application_id
    where b.user_id = a.user_id and b.id <> a.id and o.arrived_at < coalesce(p_left_at, p_arrived_at) and o.left_at > p_arrived_at) then
    raise exception 'ELSEWHERE';
  end if;
  insert into public.attendance (application_id, arrived_at, left_at, absent) values (p_application, p_arrived_at, p_left_at, p_absent)
  on conflict (application_id) do update set arrived_at = excluded.arrived_at, left_at = excluded.left_at, absent = excluded.absent,
    version = v_version + 1;
  return v_version + 1;
end $$;

drop function public.submit_attendance(uuid);
-- Gives the hours for everyone who is written down. Safe to run again: it only adds what changed.
-- Time counts inside the hours of the event, rounded down to 15 minutes. Less than
-- 30 minutes is nothing, and one day is 6 hours at most.
-- p_seen is the version of each person on the page, so nobody confirms times they have not read.
create function public.submit_attendance(p_event uuid, p_seen jsonb) returns int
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
  if exists (select from public.applications a left join public.attendance t on t.application_id = a.id
    where a.event_id = p_event and a.status in ('confirmed', 'attended', 'no_show')
      and coalesce(t.version, 0) is distinct from (p_seen ->> a.id::text)::int) then raise exception 'LIST_CHANGED'; end if;
  if exists (select from public.attendance t join public.applications a on a.id = t.application_id
    where a.event_id = p_event and t.arrived_at is not null and t.left_at is null and t.revoked_at is null) then raise exception 'LEFT_MISSING'; end if;
  -- Always in the same order, so two lists submitted together cannot block each other.
  -- Someone whose times were cleared again gets the hours taken back.
  for r in select a.id, a.user_id, a.status, t.arrived_at, t.left_at, t.absent,
      case when t.absent then 'no_show' when t.left_at is null then 'confirmed' else 'attended' end as becomes
    from public.applications a join public.attendance t on t.application_id = a.id
    where a.event_id = p_event and a.status in ('confirmed', 'attended', 'no_show') and t.revoked_at is null
      and (t.absent or t.left_at is not null or a.status <> 'confirmed')
    order by a.user_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('hours:' || r.user_id, 0));
    v_had := public.minutes_of(r.id);
    v_minutes := 0;
    if r.becomes = 'attended' then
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
    if v_minutes <> v_had or r.status <> r.becomes then
      update public.applications set status = r.becomes where id = r.id;
      delete from auth.mail where user_id = r.user_id and event_id = p_event and kind in ('hours', 'no_show', 'cleared');
      perform auth.tell(r.user_id, p_event, case r.becomes when 'no_show' then 'no_show' when 'confirmed' then 'cleared' else 'hours' end, e.starts_at);
      v_done := v_done + 1;
    end if;
  end loop;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'attendance.submit', e.ngo_id, p_event, v_done::text);
  return v_done;
end $$;

-- Without names and in a new order each time, because the NGO knows the people. It sees answers
-- only in full groups of five, so it cannot watch a single one arrive. An admin who runs this NGO counts as the NGO.
create or replace function public.event_feedback(p_event uuid) returns table (rating int, comment text)
language sql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
  select g.rating, g.comment from (
    select f.rating, f.comment, n.owner_id = public.current_user_id() as own,
      row_number() over (order by f.created_at, f.application_id) as place, count(*) over () as total
    from public.feedback f join public.applications a on a.id = f.application_id
    join public.events e on e.id = a.event_id join public.ngos n on n.id = e.ngo_id
    where a.event_id = p_event and ((n.owner_id = public.current_user_id() and n.status = 'verified') or public.is_admin())) g
  where not g.own or g.place <= g.total / 5 * 5
  order by random()
$$;

-- What waits for the signed-in NGO: people who asked to join, and people whose attendance is open.
create function public.ngo_work() returns table (event_id uuid, asking int, unrecorded int)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select w.* from (
    select e.id, count(*) filter (where a.status = 'pending' and e.starts_at > now())::int as asking,
      count(*) filter (where a.status = 'confirmed' and e.starts_at <= now())::int as unrecorded
    from public.ngos n join public.events e on e.ngo_id = n.id join public.applications a on a.event_id = e.id
    where n.owner_id = public.current_user_id() and n.status = 'verified' and e.status = 'published'
      and greatest(e.ends_at + interval '72 hours', e.reopened_until) > now()
    group by e.id) w
  where w.asking + w.unrecorded > 0
$$;

drop function public.check_certificate(text);
-- Anyone with the code may check it. The code cannot be guessed, and the volunteer decides who gets it.
-- The ids are only for links, so they are empty when the page behind them is not public.
create function public.check_certificate(p_code text)
returns table (name text, milestone int, title text, ngos text[], day date, minutes int, issued_at timestamptz, valid boolean,
  city text, event_id uuid, ngo_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select u.name, c.milestone, e.title,
    array(select distinct n.legal_name from public.reward_ledger l join public.applications a on a.id = l.application_id
      join public.events v on v.id = a.event_id join public.ngos n on n.id = v.ngo_id
      where l.user_id = c.user_id and (c.application_id is null or a.id = c.application_id) and public.minutes_of(a.id) > 0 order by 1),
    (e.starts_at at time zone e.timezone)::date, m.total, c.issued_at,
    m.total > 0 and m.total >= coalesce(c.milestone, 0) * 60,
    e.city, o.event_id, o.ngo_id
  from public.certificates c join auth."user" u on u.id = c.user_id
  left join public.applications p on p.id = c.application_id left join public.events e on e.id = p.event_id
  left join lateral (select e.id as event_id, e.ngo_id where e.status = 'published' and public.ngo_is_verified(e.ngo_id)) o on true
  cross join lateral (select coalesce(sum(l.minutes), 0)::int as total from public.reward_ledger l
    where l.user_id = c.user_id and (c.application_id is null or l.application_id = c.application_id)) m
  where c.code = p_code
$$;

drop function public.event_volunteers(uuid);
-- The people of one event, for the NGO that runs it. Phone numbers only for a confirmed
-- place, and nothing personal but the name and the times from 7 days after the event.
create function public.event_volunteers(p_event uuid)
returns table (id uuid, name text, status text, queued_at timestamptz, needs text, phone text, emergency_name text, emergency_phone text,
  arrived_at timestamptz, left_at timestamptz, absent boolean, minutes int, revoked boolean, version int)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.id, u.name, a.status, a.queued_at,
    case when e.ends_at > now() - interval '7 days' then a.needs end,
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

drop function public.my_events(uuid);
-- The events the signed-in person joined, or one of them. Place, link and coordinator
-- are left out unless the event is on, because an admin may have hidden it for a reason.
create function public.my_events(p_event uuid default null)
returns table (id uuid, title text, starts_at timestamptz, ends_at timestamptz, mode text, city text, ngo_name text, status text,
  state text, line int, venue text, coordinator_name text, coordinator_phone text, meeting_url text, minutes int, code text, rated boolean,
  change_waiting boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.mode, case when s.state = 'on' then e.city end, n.legal_name, a.status, s.state,
    case when a.status = 'waitlisted' then (select count(*)::int from public.applications b
      where b.event_id = e.id and b.status = 'waitlisted' and (b.queued_at, b.id) <= (a.queued_at, a.id)) end,
    case when s.state = 'on' then e.venue end, p.coordinator_name, p.coordinator_phone, p.meeting_url,
    public.minutes_of(a.id), c.code, exists (select from public.feedback f where f.application_id = a.id),
    -- Only that something waits, never what.
    coalesce(a.status = 'confirmed' and p.proposed_at is not null and p.proposed_move and e.ends_at > now(), false)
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

create or replace function auth.queue_reminders() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  -- What someone wrote about their health is deleted, not only hidden, a week after the event.
  update public.applications a set needs = null from public.events e
  where e.id = a.event_id and a.needs is not null and e.ends_at < now() - interval '7 days';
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

drop function auth.take_mail();
-- Two senders never take the same email. One that was not sent is tried again later, 5 times in all.
create function auth.take_mail()
returns table (id bigint, tries int, email text, kind text, event_id uuid, starts_at timestamptz, title text, ngo text)
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  with taken as (
    update auth.mail m set tries = m.tries + 1, next_try_at = now() + interval '5 minutes' * (m.tries + 1)
    where m.id in (select q.id from auth.mail q where q.next_try_at <= now() and q.tries < 5 order by q.id limit 20 for update skip locked)
    returning m.*)
  select t.id, t.tries, u.email, t.kind, t.event_id, coalesce(e.starts_at, t.starts_at), e.title, n.legal_name
  from taken t join auth."user" u on u.id = t.user_id left join public.events e on e.id = t.event_id left join public.ngos n on n.id = e.ngo_id
  order by t.id
$$;

grant execute on function public.end_event(uuid), public.ngo_work(), public.mark_attendance(uuid, timestamptz, timestamptz, boolean, int),
  public.submit_attendance(uuid, jsonb), public.check_certificate(text), public.event_volunteers(uuid), public.my_events(uuid) to volunteerhub_app;
revoke execute on all functions in schema auth from public;
grant execute on function auth.take_mail() to volunteerhub_auth;
