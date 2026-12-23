import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [admin, other] = [randomUUID(), randomUUID()];

beforeAll(async () => {
  await Promise.all([app.connect(), auth.connect(), owner.connect()]);
  for (const id of [admin, other]) {
    await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Test', $2, '1990-01-01')`, [
      id,
      `${id}@example.test`,
    ]);
  }
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [[admin, other]]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

async function adminsSeenBy(id: string) {
  await app.query("begin");
  await app.query("select set_config('app.user_id', $1, true)", [id]);
  const { rows } = await app.query("select user_id from public.admins");
  await app.query("commit");
  return rows.map((row) => row.user_id);
}

test("page queries cannot read login data", async () => {
  for (const table of ['"user"', "session", "account", "verification", '"twoFactor"', "limits"]) {
    await expect(app.query(`select * from auth.${table}`)).rejects.toThrow(/permission denied/);
  }
});

test("a person sees only their own admin row", async () => {
  expect(await adminsSeenBy(admin)).toEqual([admin]);
  expect(await adminsSeenBy(other)).toEqual([]);
  expect((await app.query("select * from public.admins")).rows).toEqual([]);
});

test("no website role can make an admin", async () => {
  await expect(app.query("insert into public.admins (user_id) values ($1)", [other])).rejects.toThrow(/permission denied/);
  await expect(app.query("delete from public.admins")).rejects.toThrow(/permission denied/);
  await expect(auth.query("insert into public.admins (user_id) values ($1)", [other])).rejects.toThrow(/permission denied/);
});

test("the login role has no special powers", async () => {
  const { rows } = await auth.query(
    "select rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user",
  );
  expect(rows).toEqual([
    { rolname: "volunteerhub_auth", rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false },
  ]);
  await expect(auth.query("create table auth.sneaky (id int)")).rejects.toThrow(/permission denied/);
});

test("turning two-factor off ends admin rights", async () => {
  await auth.query(`update "user" set "twoFactorEnabled" = true where id = $1`, [admin]);
  expect(await adminsSeenBy(admin)).toEqual([admin]);
  await auth.query(`update "user" set "twoFactorEnabled" = false where id = $1`, [admin]);
  expect(await adminsSeenBy(admin)).toEqual([]);
});

test("turning two-factor on ends older sessions", async () => {
  await auth.query(`insert into session (id, "userId", token, "expiresAt") values ($1, $2, $1, now() + interval '1 day')`, [
    randomUUID(),
    other,
  ]);
  await auth.query(`update "user" set "twoFactorEnabled" = true where id = $1`, [other]);
  expect((await auth.query(`select 1 from session where "userId" = $1`, [other])).rowCount).toBe(0);
});
