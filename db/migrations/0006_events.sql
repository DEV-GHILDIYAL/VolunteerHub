-- Events. NGOs write through the functions below; visitors read only approved events of a verified NGO.

create function public.ngo_is_verified(p_id uuid) returns boolean
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$ select exists (select from public.ngos where id = p_id and status = 'verified') $$;

-- Everything a visitor may know about an NGO. Contacts, address and files are left out on purpose.
create function public.public_ngo(p_id uuid)
returns table (id uuid, legal_name text, kind text, registration_number text, state text, darpan_id text, website text,
  causes text[], description text, checked_at timestamptz, verified_until text, is_current boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select n.id, n.legal_name, n.kind, n.registration_number, n.state, n.darpan_id, n.website, n.causes, n.description,
    (select max(r.created_at) from public.ngo_reviews r where r.ngo_id = n.id and r.decision = 'verified'),
    n.verified_until::text, n.verified_until >= public.today()
  from public.ngos n where n.id = p_id and n.status = 'verified'
$$;
grant execute on function public.ngo_is_verified(uuid), public.public_ngo(uuid) to volunteerhub_app;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  ngo_id uuid not null references public.ngos (id) on delete cascade,
  country text not null default 'IN',
  timezone text not null default 'Asia/Kolkata',
  title text not null check (char_length(title) between 10 and 100),
  cause text not null check (char_length(cause) between 1 and 40),
  description text not null check (char_length(description) between 50 and 3000),
  work text not null check (char_length(work) between 50 and 3000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  closes_at timestamptz not null check (closes_at <= starts_at),
  mode text not null check (mode in ('in_person', 'online')),
  venue text check (char_length(venue) <= 200),
  city text check (char_length(city) <= 60),
  state text check (char_length(state) <= 60),
  pin text check (pin ~ '^[1-9][0-9]{5}$'),
  map_url text check (map_url ~ '^https://' and char_length(map_url) <= 1000),
  capacity int not null check (capacity between 1 and 1000),
  join_type text not null check (join_type in ('instant', 'approval')),
  minimum_age int not null check (minimum_age between 18 and 80),
  risks text check (char_length(risks) <= 500),
  first_aid text check (char_length(first_aid) <= 500),
  women_facilities text check (char_length(women_facilities) <= 500),
  languages text[] not null check (cardinality(languages) <= 5),
  bring text check (char_length(bring) <= 500),
  provided text check (char_length(provided) <= 500),
  accessibility text check (char_length(accessibility) <= 500),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'published', 'cancelled', 'suspended')),
  status_reason text check (char_length(status_reason) <= 1000),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  published_at timestamptz,
  approved_at timestamptz,
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
  check (mode = 'online' or num_nulls(venue, city, state, pin, risks, first_aid, women_facilities) = 0),
  check (mode = 'in_person' or num_nonnulls(venue, city, state, pin, map_url) = 0)
);
create index on public.events (ngo_id);
create index on public.events (starts_at) where status = 'published';
create index on public.events (sent_at) where status = 'submitted';
alter table public.events enable row level security;
create policy "everyone sees published events of verified NGOs" on public.events for select to volunteerhub_app
  using (status in ('published', 'cancelled') and published_at is not null and public.ngo_is_verified(ngo_id));
create policy "owner sees all, admin what was sent" on public.events for select to volunteerhub_app
  using (ngo_id = (select n.id from public.ngos n where n.owner_id = public.current_user_id())
    or (status <> 'draft' and (select public.is_admin())));
create policy "owner deletes a draft" on public.events for delete to volunteerhub_app
  using (status = 'draft' and ngo_id = (select n.id from public.ngos n where n.owner_id = public.current_user_id()));
grant select, delete on public.events to volunteerhub_app;

-- Apart from the event, so that a page about an event cannot show these by mistake.
create table public.event_private (
  event_id uuid primary key references public.events (id) on delete cascade,
  coordinator_name text not null check (char_length(coordinator_name) between 1 and 80),
  coordinator_phone text not null check (coordinator_phone ~ '^\+?[0-9]{8,15}$'),
  meeting_url text check (meeting_url ~ '^https://' and char_length(meeting_url) <= 1000)
);
alter table public.event_private enable row level security;
create policy "owner sees all, admin what was sent" on public.event_private for select to volunteerhub_app
  using (exists (select from public.events e where e.id = event_id
    and (e.ngo_id = (select n.id from public.ngos n where n.owner_id = public.current_user_id())
      or (e.status <> 'draft' and (select public.is_admin())))));
grant select on public.event_private to volunteerhub_app;

alter table public.audit_log add column event_id uuid;

-- The first three events of an NGO are checked by an admin. Only the functions below use this.
create function public.ngo_is_new(p_id uuid) returns boolean
language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select count(*) < 3 from public.events where ngo_id = p_id and approved_at is not null and status <> 'suspended'
$$;

-- Creates an event (no id) or changes one. Returns its id, and the admins to tell if it needs a new check.
create function public.save_event(p_id uuid, p jsonb, out id uuid, out tell text[])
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
    if not public.ngo_can_publish(n.id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if (select count(*) from public.events v where v.ngo_id = n.id and v.created_at > now() - interval '1 day')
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
      update public.events v set status = 'submitted', sent_at = clock_timestamp(), published_at = null where v.id = p_id;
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

-- Publishes a draft, or sends it to the admins. Returns the admins to tell, or nothing if it is published.
create function public.publish_event(p_id uuid) returns text[]
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  n public.ngos;
  e public.events;
  v_new boolean;
  v_check boolean;
begin
  select * into n from public.ngos where owner_id = public.current_user_id() for update;
  if not found or not public.ngo_can_publish(n.id) then raise exception 'NGO_NOT_VERIFIED'; end if;
  select * into e from public.events where id = p_id and ngo_id = n.id and status = 'draft' for update;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  if e.closes_at <= now() then raise exception 'EVENT_IN_PAST'; end if;
  v_new := public.ngo_is_new(n.id);
  if v_new and (select count(*) from public.events where ngo_id = n.id and status in ('submitted', 'published') and ends_at > now()) >= 3
  then raise exception 'TOO_MANY_LIVE'; end if;

  -- A draft that was sent before is one an admin returned, so an admin looks again.
  v_check := v_new or e.sent_at is not null;
  update public.events set status_reason = null,
    status = case when v_check then 'submitted' else 'published' end,
    sent_at = case when v_check then clock_timestamp() end,
    published_at = case when v_check then null else now() end
  where id = p_id;
  insert into public.audit_log (actor_id, action, ngo_id, event_id)
  values (public.current_user_id(), case when v_check then 'event.submit' else 'event.publish' end, n.id, p_id);
  return case when v_check then array(select user_id from public.admins) end;
end $$;

create function public.cancel_event(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'CANCEL_REASON_REQUIRED'; end if;
  update public.events e set status = 'cancelled', status_reason = btrim(p_reason)
  from public.ngos n
  where e.id = p_id and n.id = e.ngo_id and n.owner_id = public.current_user_id()
    and e.status in ('submitted', 'published') and e.ends_at > now()
  returning n.id into v_ngo;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'event.cancel', v_ngo, p_id, btrim(p_reason));
end $$;

-- Returns the account to tell.
create function public.review_event(p_id uuid, p_sent_at timestamptz, p_decision text, p_reason text) returns text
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
    when 'suspended' then p_decision = 'reinstated'
  end, false) then raise exception 'CHANGED'; end if;
  if p_decision in ('returned', 'suspended') and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_decision = 'approved' then
    if not public.ngo_can_publish(e.ngo_id) then raise exception 'NGO_NOT_VERIFIED'; end if;
    if e.closes_at <= now() then raise exception 'EVENT_IN_PAST'; end if;
  end if;

  update public.events set
    status = case p_decision when 'returned' then 'draft' when 'suspended' then 'suspended' else 'published' end,
    status_reason = case when p_decision in ('returned', 'suspended') then btrim(p_reason) end,
    published_at = case p_decision when 'approved' then now() else published_at end,
    approved_at = case p_decision when 'approved' then now() else approved_at end
  where id = p_id;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'event.' || p_decision, e.ngo_id, p_id, nullif(btrim(p_reason), ''));
  return v_owner;
end $$;
grant execute on function public.save_event(uuid, jsonb), public.publish_event(uuid), public.cancel_event(uuid, text),
  public.review_event(uuid, timestamptz, text, text) to volunteerhub_app;
