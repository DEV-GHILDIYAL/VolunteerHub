-- Login data. Only volunteerhub_auth can enter this schema, so a mistake in a
-- normal page query (volunteerhub_app) can never read a password hash or session.
-- Column names are the ones the Better Auth library expects.
create table auth."user" (
  id text primary key,
  name text not null check (char_length(name) between 1 and 80),
  email text not null unique check (email = lower(email)),
  "emailVerified" boolean not null default false,
  image text,
  "dateOfBirth" date not null,
  "termsAcceptedAt" timestamptz not null default now(),
  "twoFactorEnabled" boolean not null default false,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table auth.session (
  id text primary key,
  "userId" text not null references auth."user" (id) on delete cascade,
  token text not null unique,
  "expiresAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index on auth.session ("userId");

create table auth.account (
  id text primary key,
  "userId" text not null references auth."user" (id) on delete cascade,
  "accountId" text not null,
  "providerId" text not null,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  unique ("providerId", "accountId")
);
create index on auth.account ("userId");

create table auth.verification (
  id text primary key,
  identifier text not null,
  value text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index on auth.verification (identifier);

create table auth."twoFactor" (
  id text primary key,
  "userId" text not null unique references auth."user" (id) on delete cascade,
  secret text not null,
  "backupCodes" text not null,
  verified boolean not null default true,
  "failedVerificationCount" integer not null default 0,
  "lockedUntil" timestamptz
);

-- Counts tries per internet address and per account.
create table auth.limits (
  key text primary key,
  count integer not null,
  resets_at timestamptz not null
);
create index on auth.limits (resets_at);

-- Turning two-factor on ends every older login, because those used a password only.
create function auth.end_sessions() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from auth.session where "userId" = new.id;
  return null;
end $$;

create trigger two_factor_turned_on
after update of "twoFactorEnabled" on auth."user"
for each row when (new."twoFactorEnabled" and not old."twoFactorEnabled")
execute function auth.end_sessions();

grant usage on schema auth to volunteerhub_auth;
grant select, insert, update, delete on all tables in schema auth to volunteerhub_auth;

-- Who is an admin. No role the website uses can write here: only
-- scripts/admin.mjs can, run by hand on the server.
create table public.admins (
  user_id text primary key references auth."user" (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "see only your own row" on public.admins
  for select to volunteerhub_app using (user_id = public.current_user_id());
grant select on public.admins to volunteerhub_app;
