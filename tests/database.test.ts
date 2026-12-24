import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required. See README.md.");
const client = new pg.Client({ connectionString: url });

beforeAll(() => client.connect());
afterAll(() => client.end());

test("the app's database user has no special powers", async () => {
  const { rows } = await client.query(
    "select current_user as name, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user",
  );
  expect(rows).toEqual([
    { name: "volunteerhub_app", rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false },
  ]);
});

test("the app cannot create tables or touch migration history", async () => {
  await expect(client.query("create table public.sneaky (id int)")).rejects.toThrow(/permission denied/);
  await expect(client.query("select * from migrations.applied")).rejects.toThrow(/permission denied/);
});

test("the signed-in user lasts for one transaction only", async () => {
  const current = async () => (await client.query("select public.current_user_id() as id")).rows[0].id;
  expect(await current()).toBeNull();
  await client.query("begin");
  await client.query("select set_config('app.user_id', 'user-1', true)");
  expect(await current()).toBe("user-1");
  await client.query("commit");
  expect(await current()).toBeNull();
});

test("a stuck query cannot hold a connection for ever", async () => {
  expect((await client.query("show statement_timeout")).rows[0].statement_timeout).toBe("10s");
  expect((await client.query("show idle_in_transaction_session_timeout")).rows[0].idle_in_transaction_session_timeout).toBe("15s");
});

// Functions that run with their owner's rights skip Row Level Security.
// Add one here only after checking that it verifies the caller itself.
const reviewedDefinerFunctions = [
  "public.save_document",
  "public.open_document",
  "public.remove_document",
  "public.submit_ngo",
  "public.reopen_ngo",
  "public.review_ngo",
  "public.ngo_is_verified",
  "public.public_ngo",
  "public.save_event",
  "public.publish_event",
  "public.cancel_event",
  "public.end_event",
  "public.review_event",
  "public.join_event",
  "public.leave_event",
  "public.decide_application",
  "public.event_volunteers",
  "public.ngo_work",
  "public.my_events",
  "public.mark_attendance",
  "public.submit_attendance",
  "public.revoke_hours",
  "public.event_hours",
  "public.give_feedback",
  "public.event_feedback",
  "public.check_certificate",
  "public.file_report",
  "public.all_reports",
  "public.close_report",
  "public.suspend_person",
  "public.reopen_attendance",
  "public.recent_log",
  "public.set_pause",
  "public.my_data",
  "public.save_picture",
  "public.remove_picture",
  "public.copy_picture",
  "public.review_picture",
  "public.public_ngos",
  "public.save_photo",
  "public.remove_photo",
  "public.ask_public",
  "public.review_photo",
];
const appSchemas = `n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%' and has_schema_privilege(n.oid, 'usage')`;

test("nothing the app can reach skips Row Level Security", async () => {
  const relations = await client.query(`
    select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where ${appSchemas} and (
      (c.relkind in ('r', 'p') and not c.relrowsecurity)
      or (c.relkind = 'v' and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on'], false))
      or c.relkind in ('m', 'f'))`);
  expect(relations.rows).toEqual([]);

  const functions = await client.query(`
    select n.nspname || '.' || p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where ${appSchemas} and p.prosecdef`);
  expect(functions.rows.map((row) => row.name).filter((name) => !reviewedDefinerFunctions.includes(name))).toEqual([]);
});

test("nothing the app can reach is owned by a superuser", async () => {
  const { rows } = await client.query(`
    select name from (
      select c.relname as name, c.relowner as owner, c.relnamespace as schema from pg_class c
      union all select p.proname, p.proowner, p.pronamespace from pg_proc p
    ) o join pg_namespace n on n.oid = o.schema join pg_roles r on r.oid = o.owner
    where ${appSchemas} and (r.rolsuper or r.rolbypassrls)`);
  expect(rows).toEqual([]);
});
