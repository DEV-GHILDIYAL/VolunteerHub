-- Fixes from the second round of simulated users.

-- Someone was recorded there. Kept on the event, because a volunteer may delete the account later.
alter table public.events add column took_place boolean not null default false;
update public.events e set took_place = true where exists (select from public.applications a where a.event_id = e.id and a.status = 'attended');
create function auth.after_attended() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.events set took_place = true where id = new.event_id and not took_place;
  return null;
end $$;
create trigger after_attended after insert or update of status on public.applications for each row
when (new.status = 'attended') execute function auth.after_attended();

-- An NGO is new until three events that we approved have taken place and someone was recorded there.
-- Before, three events that were approved and cancelled at once were enough to publish anything unchecked.
create or replace function public.ngo_is_new(p_id uuid) returns boolean
language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select count(*) < 3 from public.events e
  where e.ngo_id = p_id and e.approved_at is not null and e.status = 'published' and e.ends_at <= now() and e.took_place
    and e.approved_at > coalesce((select max(suspended_at) from public.events where ngo_id = p_id), '-infinity')
$$;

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
      accessibility = x.accessibility, version = e.version + 1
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
      delete from auth.mail where event_id = p_id and kind in ('moving', 'kept', 'changed', 'contact', 'reminder', 'left');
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

create or replace function public.end_event(p_id uuid) returns void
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
  -- Someone may be late and still on the way.
  perform auth.tell_confirmed(p_id, 'ended', (select e.starts_at from public.events e where e.id = p_id));
  perform public.drop_change(p_id);
  insert into public.audit_log (actor_id, action, ngo_id, event_id) values (public.current_user_id(), 'event.end', v_ngo, p_id);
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
  update public.applications set status = 'withdrawn', needs = null, confirmed_at = null
  where event_id = p_id and user_id = public.current_user_id() and status in ('pending', 'confirmed', 'waitlisted');
  if not found then return; end if;
  delete from auth.mail where event_id = p_id and user_id = public.current_user_id();
  -- Not for a hidden event: the title may be the reason.
  perform auth.tell(public.current_user_id(), p_id, 'left', v_starts_at) from public.events e
  where e.id = p_id and e.status = 'published' and public.ngo_is_verified(e.ngo_id);
  perform auth.fill_places(p_id);
end $$;

alter table public.event_private add column move_since timestamptz;
update public.event_private set move_since = proposed_at where proposed_move;
create function auth.before_move_change() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  -- Saving the same wish again does not start the count again.
  new.move_since := case when not new.proposed_move then null when old.proposed_move then old.move_since else now() end;
  return new;
end $$;
create trigger before_move_change before update on public.event_private for each row execute function auth.before_move_change();

-- Whoever read that the time or place may change also hears that it does not.
create function auth.after_move_dropped() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform auth.tell(a.user_id, e.id, 'kept', e.starts_at)
  from public.events e join public.applications a on a.event_id = e.id
  where e.id = new.event_id and e.status = 'published' and e.ends_at > now() and a.status = 'confirmed'
    -- Not to those whose first email has not gone out.
    and not exists (select from auth.mail m where m.event_id = e.id and m.user_id = a.user_id and m.kind = 'moving')
    and (e.starts_at <= now() + interval '3 hours' or old.move_since <= now() - interval '10 minutes');
  return null;
end $$;
-- An approval turns `proposed_move` off first and leaves `proposed_at` as it was. Then the change did go through.
create trigger after_move_dropped after update on public.event_private for each row
when (old.proposed_move and not new.proposed_move and new.proposed_at is distinct from old.proposed_at)
execute function auth.after_move_dropped();
revoke execute on all functions in schema auth from public;
