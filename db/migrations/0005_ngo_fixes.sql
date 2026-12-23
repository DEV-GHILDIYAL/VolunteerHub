-- Fixes from the security review of 0004.

-- A letter from another alphabet that looks the same would hide a duplicate.
alter table public.ngos
  add check (octet_length(registration_number) = char_length(registration_number)),
  add check (octet_length(darpan_id) = char_length(darpan_id)),
  add column darpan_key text generated always as (nullif(upper(regexp_replace(darpan_id, '[^A-Za-z0-9]', '', 'g')), '')) stored,
  add column suspended_from text;
create index on public.ngos (darpan_key);

-- An NGO suspended before it was approved must not block the real holder of the number.
drop index public.ngos_one_per_registration;
create unique index ngos_one_per_registration on public.ngos (country, kind, state, registration_key)
  where status = 'verified' or (status = 'suspended' and coalesce(suspended_from, 'verified') = 'verified');

create or replace function public.save_document(p_kind text, p_data bytea) returns void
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
  -- Files of applications nobody sent must not fill the space for good.
  delete from public.ngo_documents d using public.ngos o
  where o.id = d.ngo_id and o.submitted_at is null and d.uploaded_at < now() - interval '30 days';
  -- A full disk would stop the whole site, so uploads stop first.
  -- The second limit counts space that deleted files still hold until it is reused.
  if (select coalesce(sum(size), 0) from public.ngo_documents) + length(p_data) > 5368709120
    or pg_total_relation_size('public.ngo_documents') > 10737418240
  then raise exception 'STORAGE_FULL'; end if;

  -- A new row, not an update, so an id always means the same file.
  delete from public.ngo_documents where ngo_id = v_ngo and kind = p_kind;
  insert into public.ngo_documents (ngo_id, kind, mime, size, data) values (v_ngo, p_kind, v_mime, length(p_data), p_data);
  insert into public.audit_log (actor_id, action, ngo_id, detail)
  values (public.current_user_id(), 'document.save', v_ngo, p_kind || ' ' || encode(sha256(p_data), 'hex'));
end $$;

create or replace function public.submit_ngo() returns text[]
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
  -- What was sent, because the NGO can change it later.
  insert into public.audit_log (actor_id, action, ngo_id, detail)
  values (public.current_user_id(), 'ngo.submit', n.id, concat_ws(' | ', n.legal_name, n.kind, n.registration_number, n.state, n.darpan_id));
  return array(select user_id from public.admins);
end $$;

create or replace function public.reopen_ngo() returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
begin
  update public.ngos set status = 'draft', appealed = appealed or status = 'rejected'
  where owner_id = public.current_user_id() and (status = 'verified' or (status = 'rejected' and not appealed))
  returning id into v_ngo;
  if not found then raise exception 'NOT_OPEN'; end if;
  insert into public.audit_log (actor_id, action, ngo_id) values (public.current_user_id(), 'ngo.reopen', v_ngo);
end $$;

create or replace function public.review_ngo(p_id uuid, p_submitted_at timestamptz, p_decision text, p_checks text[], p_reason text, p_notes text)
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
    -- Otherwise an NGO could avoid a suspension by reopening its application first.
    when 'draft' then p_decision = 'suspended'
    when 'changes_requested' then p_decision = 'suspended'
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
      status = case p_decision when 'reinstated' then coalesce(suspended_from, 'verified') else p_decision end,
      suspended_from = case p_decision when 'suspended' then status end,
      status_reason = case when p_decision in ('verified', 'reinstated') then null else btrim(p_reason) end,
      verified_until = case p_decision
        when 'verified' then least((public.today() + interval '1 year')::date, expires_on) else verified_until end,
      appealed = appealed and p_decision <> 'verified'
    where id = n.id;
  exception when unique_violation then raise exception 'DUPLICATE';
  end;
  insert into public.ngo_reviews (ngo_id, admin_id, decision, checks, reason, notes)
  values (n.id, public.current_user_id(), p_decision, coalesce(p_checks, '{}'), nullif(btrim(p_reason), ''), nullif(btrim(p_notes), ''));
  insert into public.audit_log (actor_id, action, ngo_id, detail)
  values (public.current_user_id(), 'ngo.' || p_decision, n.id, nullif(btrim(p_reason), ''));
  return n.owner_id;
end $$;
