-- Deny by default. Each later table must enable Row Level Security and grant
-- volunteerhub_app only what it needs.
revoke all on schema public from public;
grant usage on schema public to volunteerhub_app;

alter default privileges revoke execute on functions from public;

-- The signed-in user for this transaction. The app sets it with
-- set_config('app.user_id', <id>, true); no user means null, which matches no row.
create function public.current_user_id() returns text
language sql stable
set search_path = ''
as $$ select nullif(current_setting('app.user_id', true), '') $$;

grant execute on function public.current_user_id() to volunteerhub_app;
