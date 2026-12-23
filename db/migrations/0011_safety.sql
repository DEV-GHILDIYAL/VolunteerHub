-- Reports, suspended accounts, pausing parts of the site, a copy of your data, and deleting an account.

alter table auth."user" add column "suspendedAt" timestamptz;
alter table public.events add column reopened_until timestamptz;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default 'R-' || upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  -- Empty once that account is deleted. The report itself stays.
  reporter_id text references auth."user" (id) on delete set null,
  kind text not null check (kind in ('child_safety', 'harassment', 'unsafe', 'fake', 'money', 'discrimination', 'attendance', 'other')),
  event_id uuid references public.events (id) on delete set null,
  ngo_id uuid references public.ngos (id) on delete set null,
  -- A volunteer that an NGO reports.
  person_id text references auth."user" (id) on delete set null,
  -- Stays true when that person deletes their account.
  on_person boolean not null default false,
  about text not null check (char_length(about) between 1 and 300),
  details text not null check (char_length(details) between 10 and 2000),
  created_at timestamptz not null default now(),
  answer text check (char_length(answer) between 1 and 1000),
  closed_at timestamptz,
  closed_by text,
  check ((answer is null) = (closed_at is null))
);
create index on public.reports (created_at) where closed_at is null;
create index on public.reports (reporter_id, created_at);
alter table public.reports enable row level security;
create policy "only your own" on public.reports for select to volunteerhub_app using (reporter_id = public.current_user_id());
-- Not who it is about: an NGO must not learn a volunteer's account id.
grant select (id, reference, reporter_id, kind, about, details, created_at, answer, closed_at) on public.reports to volunteerhub_app;

create function public.is_urgent(p_kind text) returns boolean
language sql immutable
set search_path = pg_catalog, pg_temp
as $$ select p_kind in ('child_safety', 'harassment', 'unsafe') $$;

-- About an event, an NGO, one volunteer at the reporter's own event, or none of them. Returns the reference number.
create function public.file_report(p_kind text, p_event uuid, p_ngo uuid, p_application uuid, p_details text) returns text
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_user text := public.current_user_id();
  v_about text := 'VolunteerHub';
  v_person text;
  r public.reports;
begin
  if not exists (select from auth."user" where id = v_user) then raise exception 'NOT_ALLOWED'; end if;
  if num_nonnulls(p_event, p_ngo, p_application) > 1 then raise exception 'CHANGED'; end if;
  -- Reports about safety are never stopped by the normal limit.
  if (select count(*) from public.reports where reporter_id = v_user and created_at > now() - interval '1 day')
    >= (case when public.is_urgent(p_kind) then 100 else 20 end) then raise exception 'TOO_MANY_REPORTS'; end if;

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
  end if;
  if p_kind = 'attendance' and not exists (
    select from public.applications a join public.events e on e.id = a.event_id
    where e.id = p_event and a.user_id = v_user and a.status in ('confirmed', 'attended', 'no_show')
      and now() between e.ends_at and e.ends_at + interval '14 days') then raise exception 'ATTENDANCE_REPORT_CLOSED'; end if;

  insert into public.reports (reporter_id, kind, event_id, ngo_id, person_id, on_person, about, details)
  values (v_user, p_kind, p_event, p_ngo, v_person, v_person is not null, v_about, btrim(p_details)) returning * into r;
  perform auth.tell(user_id, r.id, case when public.is_urgent(p_kind) then 'urgent_report' else 'report' end, now()) from public.admins;
  return r.reference;
end $$;

create function public.all_reports(p_open boolean)
returns table (id uuid, reference text, kind text, urgent boolean, event_id uuid, ngo_id uuid, about text, details text, created_at timestamptz,
  answer text, closed_at timestamptz, reporter text, is_person boolean, suspended boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select r.id, r.reference, r.kind, public.is_urgent(r.kind), r.event_id, r.ngo_id, r.about, r.details, r.created_at, r.answer, r.closed_at,
    u.name, r.person_id is not null, p."suspendedAt" is not null
  from public.reports r left join auth."user" u on u.id = r.reporter_id left join auth."user" p on p.id = r.person_id
  where public.is_admin() and (r.closed_at is null) = p_open
  order by case when p_open then public.is_urgent(r.kind) end desc, case when p_open then r.created_at end, r.closed_at desc
  limit 100
$$;

create function public.close_report(p_id uuid, p_answer text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  r public.reports;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(btrim(p_answer), '') = '' then raise exception 'ANSWER_REQUIRED'; end if;
  update public.reports set answer = btrim(p_answer), closed_at = now(), closed_by = public.current_user_id(),
    -- An open report keeps the name of someone who left, so that leaving does not end it.
    about = case when on_person and person_id is null then 'A deleted account' else about end
  where id = p_id and closed_at is null returning * into r;
  if not found then raise exception 'CHANGED'; end if;
  if r.reporter_id is not null then perform auth.tell(r.reporter_id, r.id, 'answer', now()); end if;
  insert into public.audit_log (actor_id, action, ngo_id, event_id, detail)
  values (public.current_user_id(), 'report.close', r.ngo_id, r.event_id, r.reference);
end $$;

-- Gives up every coming place of a person, so that others get them.
create function auth.leave_everything(p_user text) returns void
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
    update public.applications set status = 'withdrawn', needs = null, confirmed_at = null where event_id = v_event and user_id = p_user;
    perform auth.fill_places(v_event);
  end loop;
  delete from auth.mail where user_id = p_user;
end $$;

-- Closes or opens the account of the volunteer a report is about.
create function public.suspend_person(p_report uuid, p_on boolean, p_reason text) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  r public.reports;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'ANSWER_REQUIRED'; end if;
  select * into r from public.reports where id = p_report;
  if r.person_id is null or exists (select from public.admins where user_id = r.person_id) then raise exception 'NOT_ALLOWED'; end if;
  update auth."user" set "suspendedAt" = case when p_on then now() end where id = r.person_id and ("suspendedAt" is null) = p_on;
  if not found then raise exception 'CHANGED'; end if;
  if p_on then
    delete from auth.session where "userId" = r.person_id;
    perform auth.leave_everything(r.person_id);
  end if;
  perform auth.tell(r.person_id, r.id, case when p_on then 'suspended' else 'unsuspended' end, now());
  insert into public.audit_log (actor_id, action, event_id, detail)
  values (public.current_user_id(), case when p_on then 'person.suspend' else 'person.unsuspend' end, r.event_id,
    concat_ws(': ', r.reference, btrim(p_reason)));
end $$;

-- After a report about attendance the NGO may need its closed list once more.
create function public.reopen_attendance(p_event uuid) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
  v_owner text;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  update public.events set reopened_until = now() + interval '48 hours'
  where id = p_event and status = 'published' and ends_at between now() - interval '30 days' and now() returning * into e;
  if not found then raise exception 'EVENT_CLOSED'; end if;
  select owner_id into v_owner from public.ngos where id = e.ngo_id;
  if v_owner = public.current_user_id() then raise exception 'OWN_NGO'; end if;
  perform auth.tell(v_owner, e.id, 'reopened', e.starts_at);
  insert into public.audit_log (actor_id, action, ngo_id, event_id) values (public.current_user_id(), 'attendance.reopen', e.ngo_id, e.id);
end $$;

create or replace function public.open_attendance(p_event uuid) returns public.events
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  e public.events;
begin
  select v.* into e from public.events v join public.ngos n on n.id = v.ngo_id
  where v.id = p_event and n.owner_id = public.current_user_id() and n.status = 'verified' for update of v;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if e.status <> 'published' or now() < e.starts_at - interval '1 hour'
    or now() > greatest(e.ends_at + interval '72 hours', e.reopened_until) then
    raise exception 'ATTENDANCE_CLOSED';
  end if;
  return e;
end $$;

create function public.recent_log() returns table (at timestamptz, actor text, action text, ngo text, event text, detail text)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select l.at, u.name, l.action, n.legal_name, e.title, l.detail from public.audit_log l
  left join auth."user" u on u.id = l.actor_id left join public.ngos n on n.id = l.ngo_id left join public.events e on e.id = l.event_id
  where public.is_admin() order by l.id desc limit 200
$$;

-- Switches for a bad day: an attack, or a mistake that has to be stopped first and understood later.
create table public.pauses (
  what text primary key check (what in ('sign_up', 'join', 'publish', 'upload')),
  since timestamptz not null default now()
);
alter table public.pauses enable row level security;
create policy "everyone may know" on public.pauses for select to volunteerhub_app using (true);
grant select on public.pauses to volunteerhub_app;

create function public.set_pause(p_what text, p_on boolean) returns void
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_on then insert into public.pauses (what) values (p_what) on conflict do nothing;
  else delete from public.pauses where what = p_what; end if;
  insert into public.audit_log (actor_id, action, detail)
  values (public.current_user_id(), case when p_on then 'site.pause' else 'site.resume' end, p_what);
end $$;

create function auth.is_paused(p_what text) returns boolean
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$ select exists (select from public.pauses where what = p_what) $$;

create function auth.stop_if_paused() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if auth.is_paused(tg_argv[0]) then raise exception 'PAUSED'; end if;
  return new;
end $$;
create trigger paused_new before insert on public.applications for each row execute function auth.stop_if_paused('join');
create trigger paused_again before update of status on public.applications for each row
when (old.status = 'withdrawn' and new.status <> 'withdrawn') execute function auth.stop_if_paused('join');
create trigger paused_publish before update of status on public.events for each row
when (old.status = 'draft' and new.status in ('submitted', 'published')) execute function auth.stop_if_paused('publish');
create trigger paused_upload before insert on public.ngo_documents for each row execute function auth.stop_if_paused('upload');

-- Everything we hold about the signed-in person, except the password and the files they uploaded.
create function public.my_data() returns jsonb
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
        'status', a.status, 'support_needed', a.needs, 'joined_at', a.created_at, 'arrived_at', t.arrived_at, 'left_at', t.left_at,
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

grant execute on function public.file_report(text, uuid, uuid, uuid, text), public.all_reports(boolean), public.close_report(uuid, text),
  public.suspend_person(uuid, boolean, text), public.reopen_attendance(uuid), public.recent_log(), public.set_pause(text, boolean),
  public.my_data() to volunteerhub_app;

-- Deletes an account. The caller has checked the password. A volunteer disappears completely.
-- The hours and certificates of other people hang on the events of an NGO, so there only
-- the person is removed: the account becomes an empty shell that nobody can log in to.
create function auth.delete_account(p_user text) returns void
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

-- Run every hour by the mail sender. We keep nothing longer than the privacy notice says.
create function auth.clean_up() returns void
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
$$;
revoke execute on all functions in schema auth from public;
grant execute on function auth.delete_account(text), auth.clean_up(), auth.is_paused(text) to volunteerhub_auth;
