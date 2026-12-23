-- Pictures: the logo and the cover of an NGO, and one picture for each event.
-- The website makes every picture anew before it gets here, so nothing that was hidden in the file is left.
-- Like texts, the pictures of a new NGO wait for an admin.

create table public.pictures (
  id uuid primary key default gen_random_uuid(),
  ngo_id uuid not null references public.ngos (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  kind text not null check (kind in ('logo', 'cover', 'event')),
  -- 'waiting' with a draft or a sent event goes online together with it.
  state text not null check (state in ('waiting', 'live', 'refused')),
  reason text check (char_length(reason) <= 500),
  mime text not null check (mime in ('image/webp', 'image/jpeg')),
  -- Two sizes. A refused picture is deleted, and only the reason stays.
  data bytea check (length(data) <= 1500000),
  small bytea check (length(small) <= 500000),
  created_at timestamptz not null default now(),
  check ((kind = 'event') = (event_id is not null)),
  check ((state = 'refused') = (reason is not null) and (state = 'refused') = (data is null) and (data is null) = (small is null))
);
alter table public.pictures alter column data set storage external, alter column small set storage external;
create unique index pictures_one_each on public.pictures (ngo_id, kind, event_id, state) nulls not distinct;
create index on public.pictures (event_id, state);
create index on public.pictures (created_at) where state = 'waiting';
alter table public.pictures enable row level security;
-- The inner select sees only events that this visitor may see.
create policy "everyone sees what is online" on public.pictures for select to volunteerhub_app
  using (state = 'live' and public.ngo_is_verified(ngo_id)
    and (event_id is null or exists (select from public.events e where e.id = event_id and e.status in ('published', 'cancelled'))));
create policy "owner sees all, admin what was sent" on public.pictures for select to volunteerhub_app
  using (ngo_id = (select n.id from public.ngos n where n.owner_id = public.current_user_id())
    or ((select public.is_admin()) and (event_id is null or exists (select from public.events e where e.id = event_id and e.status <> 'draft'))));
grant select on public.pictures to volunteerhub_app;
create trigger paused_upload before insert on public.pictures for each row execute function auth.stop_if_paused('upload');

-- Returns the ids of the admins when they have something new to check.
create function public.save_picture(p_kind text, p_event uuid, p_data bytea, p_small bytea) returns text[]
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ngo uuid;
  v_status text;
  v_state text := 'live';
  v_mime text;
begin
  select id into v_ngo from public.ngos where owner_id = public.current_user_id() and status = 'verified' for update;
  if not found then raise exception 'NGO_NOT_VERIFIED'; end if;
  if p_kind = 'event' then
    select status into v_status from public.events
    where id = p_event and ngo_id = v_ngo and status in ('draft', 'submitted', 'published') and ends_at > now() for update;
    if not found then raise exception 'EVENT_CLOSED'; end if;
  elsif p_event is not null then raise exception 'EVENT_CLOSED';
  end if;
  if v_status in ('draft', 'submitted') or public.ngo_is_new(v_ngo) then v_state := 'waiting'; end if;
  v_mime := case
    when substring(p_data from 1 for 3) = '\xffd8ff'::bytea and substring(p_small from 1 for 3) = '\xffd8ff'::bytea then 'image/jpeg'
    when substring(p_data from 1 for 4) = '\x52494646'::bytea and substring(p_data from 9 for 4) = '\x57454250'::bytea
      and substring(p_small from 1 for 4) = '\x52494646'::bytea and substring(p_small from 9 for 4) = '\x57454250'::bytea then 'image/webp'
  end;
  if v_mime is null then raise exception 'BAD_PICTURE'; end if;
  -- A full disk would stop the whole site, so uploads stop first.
  if pg_total_relation_size('public.pictures') > 4294967296 then raise exception 'STORAGE_FULL'; end if;

  -- A new row, not an update, so an id always means the same picture. The one that is online stays while the new one waits.
  delete from public.pictures where ngo_id = v_ngo and kind = p_kind and event_id is not distinct from p_event
    and (state <> 'live' or v_state = 'live');
  insert into public.pictures (ngo_id, event_id, kind, state, mime, data, small) values (v_ngo, p_event, p_kind, v_state, v_mime, p_data, p_small);
  -- An admin must decide about the picture they saw, not about a later one.
  if v_status = 'submitted' then update public.events set sent_at = clock_timestamp() where id = p_event; end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'picture.save', v_ngo, p_event, p_kind || ' ' || encode(sha256(p_data), 'hex'));
  return case when v_state = 'waiting' and v_status is distinct from 'draft' and v_status is distinct from 'submitted'
    then array(select user_id from public.admins) end;
end $$;

create function public.remove_picture(p_id uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_gone record;
begin
  delete from public.pictures p using public.ngos n
  where p.id = p_id and n.id = p.ngo_id and n.owner_id = public.current_user_id()
  returning p.ngo_id, p.event_id, p.kind into v_gone;
  if not found then raise exception 'CHANGED'; end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'picture.remove', v_gone.ngo_id, v_gone.event_id, v_gone.kind);
end $$;

-- For next month's event, from last month's.
create function public.copy_picture(p_from uuid, p_to uuid) returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $$
  insert into public.pictures (ngo_id, event_id, kind, state, mime, data, small)
  select p.ngo_id, p_to, 'event', 'waiting', p.mime, p.data, p.small
  from public.pictures p join public.ngos n on n.id = p.ngo_id join public.events e on e.id = p_to and e.ngo_id = n.id
  where p.event_id = p_from and p.state <> 'refused' and n.owner_id = public.current_user_id() and n.status = 'verified' and e.status = 'draft'
    and not exists (select from public.pictures where event_id = p_to)
  order by p.created_at desc limit 1
$$;

-- An admin lets a waiting picture go online, or takes any picture down. Returns the owner of the NGO.
create function public.review_picture(p_id uuid, p_ok boolean, p_reason text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  p public.pictures;
  v_owner text;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into p from public.pictures where id = p_id for update;
  if not found or p.state = 'refused' then raise exception 'CHANGED'; end if;
  select owner_id into v_owner from public.ngos where id = p.ngo_id;
  if v_owner = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  -- The picture of a draft is nobody's business, and one that was sent with its event is decided with it.
  if p.event_id is not null and exists (select from public.events where id = p.event_id and (status = 'draft' or (p_ok and status <> 'published'))) then
    raise exception 'CHANGED';
  end if;
  if p_ok then
    if p.state <> 'waiting' then raise exception 'CHANGED'; end if;
    delete from public.pictures where ngo_id = p.ngo_id and kind = p.kind and event_id is not distinct from p.event_id and id <> p_id;
    update public.pictures set state = 'live' where id = p_id;
  else
    if coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
    delete from public.pictures where ngo_id = p.ngo_id and kind = p.kind and event_id is not distinct from p.event_id and state = 'refused';
    update public.pictures set state = 'refused', reason = btrim(p_reason), data = null, small = null where id = p_id;
  end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), case when p_ok then 'picture.approved' else 'picture.refused' end, p.ngo_id, p.event_id, p.kind);
  return v_owner;
end $$;

-- An admin who approves an event has seen its picture. An NGO we trust needs nobody.
create function auth.after_publish() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.pictures set state = 'live' where event_id = new.id and state = 'waiting';
  return null;
end $$;
create trigger after_publish after update of status on public.events for each row
when (old.status in ('draft', 'submitted') and new.status = 'published') execute function auth.after_publish();

-- The NGOs that visitors can look through: checked, with the busiest first.
create function public.public_ngos(p_limit int, p_offset int)
returns table (id uuid, legal_name text, state text, causes text[], coming int, past int)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select n.id, n.legal_name, n.state, n.causes, c.coming, c.past
  from public.ngos n cross join lateral (
    select count(*) filter (where e.starts_at > now())::int as coming, count(*) filter (where e.ends_at <= now())::int as past
    from public.events e where e.ngo_id = n.id and e.status = 'published') c
  where n.status = 'verified' and n.verified_until >= public.today()
  order by c.coming > 0 desc, c.past desc, n.legal_name, n.id limit least(p_limit, 100) offset p_offset
$$;

grant execute on function public.save_picture(text, uuid, bytea, bytea), public.remove_picture(uuid), public.copy_picture(uuid, uuid),
  public.review_picture(uuid, boolean, text), public.public_ngos(int, int) to volunteerhub_app;

-- As before, and the pictures go too.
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
revoke execute on all functions in schema auth from public;
