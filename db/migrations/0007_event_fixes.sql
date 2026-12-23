-- Fixes from the security review of 0006.

alter table public.events
  add column suspended_from text,
  add column suspended_at timestamptz,
  add column reason_public boolean not null default true;
create index on public.audit_log (ngo_id, at);

-- Hiding an event starts the count again, so the NGO cannot post the same thing unchecked.
create or replace function public.ngo_is_new(p_id uuid) returns boolean
language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select count(*) < 3 from public.events
  where ngo_id = p_id and approved_at is not null and status <> 'suspended'
    and approved_at > coalesce((select max(suspended_at) from public.events where ngo_id = p_id), '-infinity')
$$;

create or replace function public.save_event(p_id uuid, p jsonb, out id uuid, out tell text[])
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  n public.ngos;
  e public.events;
  d record;
begin
  -- The lock makes requests of one NGO wait for each other, so the limits hold.
  select * into n from public.ngos where owner_id = public.current_user_id() and status = 'verified' for update;
  if not found then raise exception 'NGO_NOT_VERIFIED'; end if;
  select * into d from jsonb_to_record(p) as x (title text, cause text, description text, work text,
    starts_at timestamptz, ends_at timestamptz, closes_at timestamptz, mode text, venue text, city text, state text, pin text,
    map_url text, capacity int, join_type text, minimum_age int, risks text, first_aid text, women_facilities text,
    languages text[], bring text, provided text, accessibility text,
    coordinator_name text, coordinator_phone text, meeting_url text);
  if d.closes_at <= now() or d.starts_at <= now() then raise exception 'EVENT_IN_PAST'; end if;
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
    id := p_id;
    update public.events v set title = d.title, cause = d.cause, description = d.description, work = d.work,
      starts_at = d.starts_at, ends_at = d.ends_at, closes_at = d.closes_at, mode = d.mode, venue = d.venue, city = d.city,
      state = d.state, pin = d.pin, map_url = d.map_url, capacity = d.capacity, join_type = d.join_type,
      minimum_age = d.minimum_age, risks = d.risks, first_aid = d.first_aid, women_facilities = d.women_facilities,
      languages = d.languages, bring = d.bring, provided = d.provided, accessibility = d.accessibility,
      -- An admin must decide about the text they read, not about a later one.
      sent_at = case when e.status = 'submitted' then clock_timestamp() else v.sent_at end
    where v.id = p_id;
    -- Otherwise a new NGO could get a harmless event approved and then rewrite it.
    if e.status = 'published' and public.ngo_is_new(n.id) then
      update public.events v set status = 'submitted', sent_at = clock_timestamp(), published_at = null, approved_at = null
      where v.id = p_id;
      tell := array(select user_id from public.admins);
    end if;
  end if;

  insert into public.event_private as v (event_id, coordinator_name, coordinator_phone, meeting_url)
  values (save_event.id, d.coordinator_name, d.coordinator_phone, d.meeting_url)
  on conflict (event_id) do update set coordinator_name = excluded.coordinator_name,
    coordinator_phone = excluded.coordinator_phone, meeting_url = excluded.meeting_url;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), case when p_id is null then 'event.create' else 'event.edit' end, n.id, save_event.id, d.title);
end $$;

create or replace function public.cancel_event(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'CANCEL_REASON_REQUIRED'; end if;
  update public.events e set status = 'cancelled', status_reason = btrim(p_reason),
    -- An admin has not read the reason of a new NGO, so visitors do not see it.
    reason_public = not public.ngo_is_new(n.id)
  from public.ngos n
  where e.id = p_id and n.id = e.ngo_id and n.owner_id = public.current_user_id()
    and e.status in ('submitted', 'published') and e.ends_at > now()
  returning n.id into v_ngo;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'event.cancel', v_ngo, p_id, btrim(p_reason));
end $$;

create or replace function public.review_event(p_id uuid, p_sent_at timestamptz, p_decision text, p_reason text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  v_owner text;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into e from public.events where id = p_id for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select owner_id into v_owner from public.ngos where id = e.ngo_id;
  if v_owner = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  if not coalesce(case e.status
    when 'submitted' then e.sent_at = p_sent_at and p_decision in ('approved', 'returned')
    when 'published' then p_decision = 'suspended'
    when 'cancelled' then p_decision = 'suspended'
    when 'suspended' then p_decision = 'reinstated'
  end, false) then raise exception 'CHANGED'; end if;
  if p_decision in ('returned', 'suspended') and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_decision = 'approved' then
    if not public.ngo_can_publish(e.ngo_id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if e.closes_at <= now() then raise exception 'EVENT_IN_PAST'; end if;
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
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'event.' || p_decision, e.ngo_id, p_id, nullif(btrim(p_reason), ''));
  return v_owner;
end $$;
