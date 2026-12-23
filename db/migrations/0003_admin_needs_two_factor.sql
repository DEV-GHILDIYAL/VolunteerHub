-- Turning two-factor off also ends admin rights. Otherwise someone with only the
-- password could set up their own authenticator and open the admin area.
-- Runs with its owner's rights, because the login role must not touch public.admins.
create function auth.end_admin() returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from public.admins where user_id = new.id;
  return null;
end $$;
revoke execute on function auth.end_admin() from public;

create trigger two_factor_turned_off
after update of "twoFactorEnabled" on auth."user"
for each row when (old."twoFactorEnabled" and not new."twoFactorEnabled")
execute function auth.end_admin();
