-- NGO applications. The owner may edit the details; status changes, files and
-- admin decisions happen only through the functions below.
create function public.is_admin() returns boolean
language sql stable
set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = public.current_user_id()) $$;
grant execute on function public.is_admin() to volunteerhub_app;

create function public.today() returns date
language sql stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Kolkata')::date $$;
grant execute on function public.today() to volunteerhub_app;

create table public.ngos (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique references auth."user" (id) on delete cascade,
  country text not null default 'IN',
  legal_name text not null check (char_length(legal_name) between 1 and 200),
  kind text not null check (kind in ('trust', 'society', 'section8')),
  registration_number text not null check (char_length(registration_number) between 1 and 60),
  -- Compared without spaces and punctuation, so "MH-12/3" and "mh 12 3" are the same.
  registration_key text not null generated always as (upper(regexp_replace(registration_number, '[^A-Za-z0-9]', '', 'g'))) stored
    check (registration_key <> ''),
  state text not null check (char_length(state) between 1 and 60),
  registered_on date not null,
  expires_on date,
  darpan_id text check (char_length(darpan_id) between 1 and 30),
  address text not null check (char_length(address) between 1 and 400),
  website text check (website ~ '^https://' and char_length(website) <= 300),
  causes text[] not null check (cardinality(causes) between 1 and 5),
  description text not null check (char_length(description) between 1 and 600),
  contact_name text check (char_length(contact_name) between 1 and 80),
  contact_role text check (char_length(contact_role) between 1 and 80),
  contact_phone text check (char_length(contact_phone) between 8 and 16),
  complaints_name text check (char_length(complaints_name) between 1 and 80),
  complaints_email text check (char_length(complaints_email) between 3 and 254),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'changes_requested', 'verified', 'rejected', 'suspended')),
  status_reason text,
  appealed boolean not null default false,
  conduct_accepted_at timestamptz,
  submitted_at timestamptz,
  verified_until date,
  created_at timestamptz not null default now(),
  check (status <> 'verified' or verified_until is not null)
);
-- One checked NGO per registration. The same number can exist in two states.
create unique index ngos_one_per_registration on public.ngos (country, kind, state, registration_key)
  where status in ('verified', 'suspended');
create index on public.ngos (status, submitted_at);
create index on public.ngos (registration_key);

alter table public.ngos enable row level security;
create policy "owner or admin reads" on public.ngos for select to volunteerhub_app
  using (owner_id = public.current_user_id() or (submitted_at is not null and public.is_admin()));
create policy "start your own" on public.ngos for insert to volunteerhub_app
  with check (owner_id = public.current_user_id());
create policy "edit your own while it is open" on public.ngos for update to volunteerhub_app
  using (owner_id = public.current_user_id() and status in ('draft', 'changes_requested'))
  with check (owner_id = public.current_user_id());
grant select on public.ngos to volunteerhub_app;
grant insert (owner_id, legal_name, kind, registration_number, state, registered_on, expires_on, darpan_id, address, website, causes, description)
  on public.ngos to volunteerhub_app;
grant update (legal_name, kind, registration_number, state, registered_on, expires_on, darpan_id, address, website, causes, description,
  contact_name, contact_role, contact_phone, complaints_name, complaints_email)
  on public.ngos to volunteerhub_app;

-- The rule for posting events. Every way to publish must check this.
create function public.ngo_can_publish(p_ngo uuid) returns boolean
language sql stable
set search_path = ''
as $$ select exists (select 1 from public.ngos where id = p_ngo and status = 'verified' and verified_until >= public.today()) $$;
grant execute on function public.ngo_can_publish(uuid) to volunteerhub_app;

create table public.ngo_documents (
  id uuid primary key default gen_random_uuid(),
  ngo_id uuid not null references public.ngos (id) on delete cascade,
  kind text not null check (kind in ('registration', 'authorisation', 'pan', 'tax_12a', 'tax_80g')),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  size integer not null check (size between 1 and 5242880),
  uploaded_at timestamptz not null default now(),
  data bytea not null,
  unique (ngo_id, kind)
);
-- These formats are already compressed.
alter table public.ngo_documents alter column data set storage external;
alter table public.ngo_documents enable row level security;
create policy "owner or admin reads" on public.ngo_documents for select to volunteerhub_app
  using (exists (select 1 from public.ngos n where n.id = ngo_id));
-- Not the file itself: open_document() is the only way to it, and it leaves a record.
grant select (id, ngo_id, kind, mime, size, uploaded_at) on public.ngo_documents to volunteerhub_app;

create table public.ngo_reviews (
  id bigint generated always as identity primary key,
  ngo_id uuid not null references public.ngos (id) on delete cascade,
  admin_id text references auth."user" (id) on delete set null,
  decision text not null,
  checks text[] not null,
  reason text check (char_length(reason) <= 1000),
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create index on public.ngo_reviews (ngo_id);
alter table public.ngo_reviews enable row level security;
create policy "admins read" on public.ngo_reviews for select to volunteerhub_app using (public.is_admin());
grant select on public.ngo_reviews to volunteerhub_app;

-- Written by the functions below. The website can neither read nor change it.
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id text,
  action text not null,
  ngo_id uuid,
  detail text
);
alter table public.audit_log enable row level security;

create function public.save_document(p_kind text, p_data bytea) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
  v_mime text;
begin
  select id into v_ngo from public.ngos
  where owner_id = public.current_user_id() and status in ('draft', 'changes_requested') for update;
  if not found then raise exception 'NOT_OPEN'; end if;

  v_mime := case
    when substring(p_data from 1 for 5) = '\x255044462d'::bytea then 'application/pdf'
    when substring(p_data from 1 for 3) = '\xffd8ff'::bytea then 'image/jpeg'
    when substring(p_data from 1 for 8) = '\x89504e470d0a1a0a'::bytea then 'image/png'
  end;
  if v_mime is null then raise exception 'BAD_FILE'; end if;
  if length(p_data) > 5242880 then raise exception 'TOO_BIG'; end if;
  -- A full disk would stop the whole site, so uploads stop first.
  if pg_total_relation_size('public.ngo_documents') > 5368709120 then raise exception 'STORAGE_FULL'; end if;

  -- A new row, not an update, so an id always means the same file.
  delete from public.ngo_documents where ngo_id = v_ngo and kind = p_kind;
  insert into public.ngo_documents (ngo_id, kind, mime, size, data) values (v_ngo, p_kind, v_mime, length(p_data), p_data);
end $$;

create function public.open_document(p_id uuid) returns table (kind text, mime text, data bytea)
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
  v_kind text;
begin
  select n.id, d.kind into v_ngo, v_kind from public.ngo_documents d join public.ngos n on n.id = d.ngo_id
  where d.id = p_id
    and (n.owner_id = public.current_user_id() or (n.submitted_at is not null and public.is_admin()));
  if not found then return; end if;
  insert into public.audit_log (actor_id, action, ngo_id, detail)
  values (public.current_user_id(), 'document.open', v_ngo, v_kind);
  return query select d.kind, d.mime, d.data from public.ngo_documents d where d.id = p_id;
end $$;

-- The owner while the application is open, or an admin at any time, because a
-- file with someone's Aadhaar in it must go at once.
create function public.remove_document(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
  v_kind text;
begin
  select n.id, d.kind into v_ngo, v_kind from public.ngo_documents d join public.ngos n on n.id = d.ngo_id
  where d.id = p_id
    and ((n.owner_id = public.current_user_id() and n.status in ('draft', 'changes_requested'))
      or (n.submitted_at is not null and public.is_admin()))
  for update of n;
  if not found then raise exception 'NOT_OPEN'; end if;
  delete from public.ngo_documents where id = p_id;
  insert into public.audit_log (actor_id, action, ngo_id, detail)
  values (public.current_user_id(), 'document.remove', v_ngo, v_kind);
end $$;

-- Returns the ids of the admins, so the caller can tell them.
create function public.submit_ngo() returns text[]
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  n public.ngos;
begin
  select * into n from public.ngos
  where owner_id = public.current_user_id() and status in ('draft', 'changes_requested') for update;
  if not found then raise exception 'NOT_OPEN'; end if;
  if n.contact_name is null or n.contact_role is null or n.contact_phone is null
    or n.complaints_name is null or n.complaints_email is null
    or (select count(*) from public.ngo_documents where ngo_id = n.id and kind in ('registration', 'authorisation')) < 2
  then raise exception 'NOT_COMPLETE'; end if;
  if n.expires_on <= public.today() then raise exception 'EXPIRED'; end if;

  update public.ngos set status = 'submitted', status_reason = null, submitted_at = clock_timestamp(), conduct_accepted_at = now()
  where id = n.id;
  return array(select user_id from public.admins);
end $$;

-- A checked NGO changes its details or renews; a rejected one appeals, once.
create function public.reopen_ngo() returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.ngos set status = 'draft', appealed = appealed or status = 'rejected'
  where owner_id = public.current_user_id() and (status = 'verified' or (status = 'rejected' and not appealed));
  if not found then raise exception 'NOT_OPEN'; end if;
end $$;

-- p_submitted_at is the version the admin was looking at. Returns the owner's id.
create function public.review_ngo(p_id uuid, p_submitted_at timestamptz, p_decision text, p_checks text[], p_reason text, p_notes text)
returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  n public.ngos;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into n from public.ngos where id = p_id and submitted_at is not null for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if n.owner_id = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  if n.submitted_at is distinct from p_submitted_at or not coalesce(case n.status
    when 'submitted' then p_decision in ('verified', 'changes_requested', 'rejected')
    when 'verified' then p_decision = 'suspended'
    when 'suspended' then p_decision = 'reinstated'
  end, false) then raise exception 'CHANGED'; end if;

  if p_decision in ('changes_requested', 'rejected', 'suspended') and coalesce(btrim(p_reason), '') = '' then
    raise exception 'REASON_REQUIRED';
  end if;
  if p_decision in ('verified', 'reinstated') and coalesce(btrim(p_notes), '') = '' then
    raise exception 'NOTES_REQUIRED';
  end if;
  if p_decision = 'verified' then
    if not coalesce(p_checks, '{}') @> array['certificate', 'record', 'expiry', 'duplicate', 'callback', 'website', 'privacy'] then
      raise exception 'CHECKS_REQUIRED';
    end if;
    -- An admin may have removed a file since it was sent.
    if (select count(*) from public.ngo_documents where ngo_id = n.id and kind in ('registration', 'authorisation')) < 2 then
      raise exception 'NOT_COMPLETE';
    end if;
    if n.expires_on <= public.today() then raise exception 'EXPIRED'; end if;
  end if;

  begin
    update public.ngos set
      status = case p_decision when 'reinstated' then 'verified' else p_decision end,
      status_reason = case when p_decision in ('verified', 'reinstated') then null else btrim(p_reason) end,
      verified_until = case p_decision
        when 'verified' then least((public.today() + interval '1 year')::date, expires_on) else verified_until end,
      appealed = appealed and p_decision <> 'verified'
    where id = n.id;
  exception when unique_violation then raise exception 'DUPLICATE';
  end;
  insert into public.ngo_reviews (ngo_id, admin_id, decision, checks, reason, notes)
  values (n.id, public.current_user_id(), p_decision, coalesce(p_checks, '{}'), nullif(btrim(p_reason), ''), nullif(btrim(p_notes), ''));
  return n.owner_id;
end $$;

grant execute on function
  public.save_document(text, bytea), public.open_document(uuid), public.remove_document(uuid),
  public.submit_ngo(), public.reopen_ngo(),
  public.review_ngo(uuid, timestamptz, text, text[], text, text)
to volunteerhub_app;
