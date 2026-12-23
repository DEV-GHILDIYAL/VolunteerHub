import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { safeNext } from "../lib/report";

const app = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const all: string[] = [];
let [ngo, otherNgo, admin, asha, kabir] = ["", "", "", "", ""];

async function as<T extends pg.QueryResultRow>(user: string, sql: string, values: unknown[] = []) {
  const client = await app.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [user]);
    const result = await client.query<T>(sql, values);
    await client.query("commit");
    return result.rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
const one = async (sql: string, values: unknown[] = []) => (await owner.query(sql, values)).rows[0];

async function newEvent({ hours = 72, capacity = 1, by = ngo } = {}): Promise<string> {
  const { id } = await one(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, 'Clean Miramar beach', 'Environment', repeat('a', 50), repeat('a', 50), s, s + interval '3 hours', s - interval '2 hours', 'online', $3, 'instant', 18, '{}',
       'published', now(), now() from public.ngos n, (select date_trunc('minute', now()) + $2 * interval '1 hour' as s) t where n.owner_id = $1 returning id`,
    [by, hours, capacity],
  );
  await owner.query("insert into public.event_private values ($1, 'Ravi', '+919876543210', 'https://meet.example.org')", [id]);
  return id;
}
const place = async (event: string, user: string, status = "confirmed") =>
  (await one("insert into public.applications (event_id, user_id, status, confirmed_at) values ($1, $2, $3, now()) returning id", [event, user, status])).id as string;
const report = async (user: string, kind: string, { event = null as string | null, ngoId = null as string | null, application = null as string | null } = {}) =>
  (await as<{ r: string }>(user, "select public.file_report($1, $2, $3, $4, 'Something bad happened here') as r", [kind, event, ngoId, application]))[0]!.r;
const mail = async (user: string) => (await owner.query("select kind from auth.mail where user_id = $1 order by id", [user])).rows.map((row) => row.kind);
const statusOf = async (id: string) => (await one("select status from public.applications where id = $1", [id]))?.status;

beforeAll(async () => {
  await Promise.all([auth.connect(), owner.connect()]);
});
beforeEach(async () => {
  [ngo, otherNgo, admin, asha, kabir] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string];
  const people = [ngo, otherNgo, admin, asha, kabir];
  all.push(...people);
  await owner.query(
    `insert into auth."user" (id, name, email, "emailVerified", "dateOfBirth") select id, 'Asha Rao', id || '@example.test', true, '1990-01-01' from unnest($1::text[]) as id`,
    [people],
  );
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
  await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description, contact_name, contact_phone, status, submitted_at, verified_until)
     select id, 'Beach Trust', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Secret address', '{Health}', 'Runs clinics', 'Asha Rao', '9876543210', 'verified', now(), public.today() + 90
     from unnest($1::text[]) as id`,
    [[ngo, otherNgo]],
  );
});
afterAll(async () => {
  await owner.query("delete from public.reports where reporter_id = any($1) or details = 'Something bad happened here'", [all]);
  await owner.query(`delete from auth."user" where id = any($1)`, [all]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

test("only the reporter and admins see a report, and the NGO never learns of it", async () => {
  const event = await newEvent();
  const reference = await report(asha, "harassment", { event });
  expect(reference).toMatch(/^R-[0-9A-F]{8}$/);
  expect(await as(asha, "select reference from public.reports")).toEqual([{ reference }]);
  for (const stranger of ["", kabir, ngo, admin]) expect(await as(stranger, "select reference from public.reports")).toEqual([]);
  await expect(as(asha, "select person_id from public.reports")).rejects.toThrow(/permission denied/);
  for (const stranger of ["", asha, ngo]) expect(await as(stranger, "select * from public.all_reports(true)")).toEqual([]);
  expect(await as(admin, "select reference, reporter, about from public.all_reports(true) where reference = $1", [reference])).toEqual([
    { reference, reporter: "Asha Rao", about: "Clean Miramar beach" },
  ]);
  expect(await mail(admin)).toContain("urgent_report");
  expect(await mail(ngo)).toEqual([]);
});

test("safety comes first in the list, and the normal limit never stops it", async () => {
  const event = await newEvent();
  for (let i = 0; i < 20; i++) await report(asha, "other", { event });
  await expect(report(asha, "money", { event })).rejects.toThrow("TOO_MANY_REPORTS");
  const urgent = await report(asha, "child_safety", { event });
  const list = (await as<{ reference: string; urgent: boolean }>(admin, "select reference, urgent from public.all_reports(true)")).map((row) => row.urgent);
  expect(list[0]).toBe(true);
  expect(list).toEqual([...list].sort((a, b) => Number(b) - Number(a)));
  expect(urgent).toBeTruthy();
});

test("what can be reported, and by whom", async () => {
  const event = await newEvent();
  const mine = await place(event, asha);
  await expect(report("", "fake", { event })).rejects.toThrow("NOT_ALLOWED");
  await owner.query("update public.events set status = 'suspended' where id = $1", [event]);
  await expect(report(kabir, "fake", { event })).rejects.toThrow("REPORT_TARGET_GONE");
  await report(asha, "fake", { event });
  for (const stranger of [asha, kabir, otherNgo, admin]) await expect(report(stranger, "harassment", { application: mine })).rejects.toThrow("REPORT_TARGET_GONE");
  await report(ngo, "harassment", { application: mine });
  await report(kabir, "other");
  await expect(report(asha, "attendance", { event })).rejects.toThrow("ATTENDANCE_REPORT_CLOSED");
  const past = await newEvent({ hours: -10 });
  await place(past, asha, "no_show");
  await report(asha, "attendance", { event: past });
  await expect(report(kabir, "attendance", { event: past })).rejects.toThrow("ATTENDANCE_REPORT_CLOSED");
});

test("an admin answers a report once, and the reporter hears it", async () => {
  await report(asha, "other");
  const [row] = await as<{ id: string }>(admin, "select id from public.all_reports(true) where about = 'VolunteerHub' order by created_at desc");
  const close = (by: string, answer: string) => as(by, "select public.close_report($1, $2)", [row!.id, answer]);
  await expect(close(asha, "x")).rejects.toThrow("NOT_ALLOWED");
  await expect(close(admin, " ")).rejects.toThrow("ANSWER_REQUIRED");
  const [mine] = await as<{ id: string }>(asha, "select id from public.reports");
  row!.id = mine!.id;
  await close(admin, "We spoke to them.");
  await expect(close(admin, "Again")).rejects.toThrow("CHANGED");
  expect(await as(asha, "select answer from public.reports")).toEqual([{ answer: "We spoke to them." }]);
  expect(await mail(asha)).toEqual(["answer"]);
});

test("a suspended volunteer is logged out and loses every coming place", async () => {
  const event = await newEvent();
  const mine = await place(event, asha);
  const next = await place(event, kabir, "waitlisted");
  await owner.query(`insert into auth.session (id, "userId", token, "expiresAt") values ($1, $2, $1, now() + interval '1 day')`, [randomUUID(), asha]);
  await report(ngo, "harassment", { application: mine });
  const [row] = await as<{ id: string }>(ngo, "select id from public.reports");
  const suspend = (by: string, on: boolean) => as(by, "select public.suspend_person($1, $2, 'Threatened people')", [row!.id, on]);
  await expect(suspend(ngo, true)).rejects.toThrow("NOT_ALLOWED");
  await suspend(admin, true);
  await expect(suspend(admin, true)).rejects.toThrow("CHANGED");
  expect((await one(`select count(*)::int as n from auth.session where "userId" = $1`, [asha])).n).toBe(0);
  expect(await statusOf(mine)).toBe("withdrawn");
  expect(await statusOf(next)).toBe("confirmed");
  expect(await mail(asha)).toEqual(["suspended"]);
  await suspend(admin, false);
  expect((await one(`select "suspendedAt" from auth."user" where id = $1`, [asha])).suspendedAt).toBe(null);
});

test("an admin opens a closed attendance list again for two days", async () => {
  const event = await newEvent({ hours: -100 });
  const mine = await place(event, asha);
  const start = (await one("select starts_at from public.events where id = $1", [event])).starts_at as Date;
  const mark = () => as(ngo, "select public.mark_attendance($1, $2, $3, false, 0)", [mine, start, new Date(start.getTime() + 2 * 3600_000)]);
  await expect(mark()).rejects.toThrow("ATTENDANCE_CLOSED");
  await expect(as(ngo, "select public.reopen_attendance($1)", [event])).rejects.toThrow("NOT_ALLOWED");
  await as(admin, "select public.reopen_attendance($1)", [event]);
  await mark();
  await as(ngo, "select public.submit_attendance($1, jsonb_build_object($2::text, 1))", [event, mine]);
  expect((await one("select public.minutes_of($1) as m", [mine])).m).toBe(120);
});

test("an admin can pause parts of the site, and leaving still works", async () => {
  const event = await newEvent({ capacity: 5 });
  await place(event, kabir);
  await expect(as(asha, "select public.set_pause('join', true)")).rejects.toThrow("NOT_ALLOWED");
  // In one transaction that is undone, so tests that run beside this one can still join.
  const client = await app.connect();
  const run = async (user: string, sql: string, values: unknown[] = []) => {
    await client.query("savepoint s");
    await client.query("select set_config('app.user_id', $1, true)", [user]);
    try {
      return (await client.query(sql, values)).rows;
    } catch (error) {
      await client.query("rollback to s");
      return (error as Error).message;
    }
  };
  const join = "select public.join_event($1, null) as s";
  await client.query("begin");
  await run(admin, "select public.set_pause('join', true)");
  expect(await run(asha, join, [event])).toBe("PAUSED");
  await run(kabir, "select public.leave_event($1)", [event]);
  expect(await run(kabir, join, [event])).toBe("PAUSED");
  await run(admin, "select public.set_pause('join', false)");
  expect(await run(asha, join, [event])).toEqual([{ s: "confirmed" }]);
  expect(await run(asha, "select * from public.recent_log()")).toEqual([]);
  expect(await run(admin, "select action from public.recent_log()")).toContainEqual({ action: "site.pause" });
  await client.query("rollback");
  client.release();
});

test("deleting a volunteer leaves nothing behind and frees their place", async () => {
  const event = await newEvent();
  const mine = await place(event, asha);
  const next = await place(event, kabir, "waitlisted");
  const past = await place(await newEvent({ hours: -10 }), asha, "attended");
  await owner.query("insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) values ($1, $2, 60, 'attended', now(), 'x')", [asha, past]);
  await owner.query("insert into public.certificates (user_id, application_id) values ($1, $2)", [asha, past]);
  await owner.query("insert into public.volunteer_private values ($1, '9876500000', 'Mother', '9876500001')", [asha]);
  const reference = await report(asha, "unsafe", { event });
  await auth.query("select auth.delete_account($1)", [asha]);
  expect(await statusOf(mine)).toBeUndefined();
  expect(await statusOf(next)).toBe("confirmed");
  const { rows: tables } = await owner.query(
    `select table_schema || '.' || quote_ident(table_name) as name, quote_ident(column_name) as col from information_schema.columns
     where table_schema in ('public', 'auth') and data_type = 'text' and table_name not in ('audit_log')`,
  );
  for (const { name, col } of tables) {
    expect((await one(`select count(*)::int as n from ${name} where ${col} like $1`, [`%${asha}%`])).n, `${name}.${col}`).toBe(0);
  }
  // The report stays, without its writer.
  expect(await one("select reporter_id from public.reports where reference = $1", [reference])).toEqual({ reporter_id: null });
});

test("when an NGO's account is deleted, other people keep their hours and certificates", async () => {
  const event = await newEvent({ hours: -100 });
  const theirs = await place(event, asha, "attended");
  await owner.query("insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) values ($1, $2, 120, 'attended', now(), 'x')", [asha, theirs]);
  const { code } = await one("insert into public.certificates (user_id, application_id) values ($1, $2) returning code", [asha, theirs]);
  const coming = await newEvent();
  await expect(auth.query("select auth.delete_account($1)", [ngo])).rejects.toThrow("EVENTS_COMING");
  await owner.query("update public.events set status = 'cancelled' where id = $1", [coming]);
  const open = await newEvent({ hours: -10 });
  await place(open, kabir);
  await expect(auth.query("select auth.delete_account($1)", [ngo])).rejects.toThrow("LIST_OPEN");
  await owner.query("update public.applications set status = 'no_show' where event_id = $1", [open]);
  const { registration_number } = await one("select registration_number from public.ngos where owner_id = $1", [ngo]);

  await auth.query("select auth.delete_account($1)", [ngo]);
  expect(await as("", "select name, ngos, minutes, valid from public.check_certificate($1)", [code])).toEqual([
    { name: "Asha Rao", ngos: ["Beach Trust"], minutes: 120, valid: true },
  ]);
  expect(await one(`select name, email, "emailVerified" from auth."user" where id = $1`, [ngo])).toEqual({
    name: "Deleted account", email: `${ngo}@deleted.invalid`, emailVerified: false,
  });
  const left = JSON.stringify(await one("select * from public.ngos where owner_id = $1", [ngo]));
  expect(left).not.toMatch(/Asha|Secret|9876543210/);
  expect((await one("select count(*)::int as n from public.event_private where event_id = $1", [event])).n).toBe(0);
  // The real NGO can apply again.
  await owner.query("update public.ngos set registration_number = $2 where owner_id = $1", [otherNgo, registration_number]);
  await auth.query("select auth.clean_up()");
  expect(await one(`select 1 as here from auth."user" where id = $1`, [ngo])).toEqual({ here: 1 });
});

test("deleting the account does not end the suspension of an NGO", async () => {
  await owner.query("update public.ngos set status = 'suspended', suspended_from = 'verified' where owner_id = $1", [ngo]);
  const { registration_number } = await one("select registration_number from public.ngos where owner_id = $1", [ngo]);
  await auth.query("select auth.delete_account($1)", [ngo]);
  await expect(owner.query("update public.ngos set registration_number = $2 where owner_id = $1", [otherNgo, registration_number])).rejects.toThrow(/ngos_one_per_registration/);
});

test("someone who leaves keeps their name in an open report, until it is answered", async () => {
  await report(ngo, "harassment", { application: await place(await newEvent(), asha) });
  await auth.query("select auth.delete_account($1)", [asha]);
  const [row] = await as<{ id: string; about: string }>(ngo, "select id, about from public.reports");
  expect(row!.about).toBe("Asha Rao");
  await as(admin, "select public.close_report($1, 'This person has left.')", [row!.id]);
  expect(await as(ngo, "select about from public.reports")).toEqual([{ about: "A deleted account" }]);
});

test("an admin's account is not deleted from the website, and pages cannot call it at all", async () => {
  await expect(auth.query("select auth.delete_account($1)", [admin])).rejects.toThrow("ADMIN_ACCOUNT");
  await expect(as(asha, "select auth.delete_account($1)", [kabir])).rejects.toThrow(/permission denied/);
});

test("a copy of your data holds yours and nobody else's", async () => {
  const event = await newEvent({ hours: -10 });
  await place(event, asha, "attended");
  await report(ngo, "harassment", { application: (await one("select id from public.applications where user_id = $1", [asha])).id });
  const [row] = await as<{ d: Record<string, unknown> }>(asha, "select public.my_data() as d");
  expect(row!.d).toMatchObject({ account: { email: `${asha}@example.test` }, events_joined: [{ event: "Clean Miramar beach" }], reports: [], ngo: null });
  expect(JSON.stringify(row!.d)).not.toMatch(/9876543210|Secret address|password/);
  expect(JSON.stringify(row!.d)).not.toContain(ngo);
  expect(await as("", "select public.my_data() as d")).toEqual([{ d: null }]);
});

test("old logins, forgotten sign-ups and unsent files are deleted", async () => {
  const forgotten = randomUUID();
  await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth", "createdAt") values ($1, 'X', $1 || '@example.test', '1990-01-01', now() - interval '31 days')`, [forgotten]);
  await owner.query(`insert into auth.session (id, "userId", token, "expiresAt") values ($1, $2, $1, now() - interval '1 minute')`, [randomUUID(), asha]);
  await owner.query("update public.ngos set status = 'rejected' where owner_id = $1", [otherNgo]);
  await owner.query("insert into public.ngo_documents (ngo_id, kind, mime, size, data) select id, 'pan', 'image/png', 1, 'x' from public.ngos where owner_id = any($1)", [[ngo, otherNgo]]);
  await owner.query("insert into public.ngo_reviews (ngo_id, decision, checks, created_at) select id, 'rejected', '{}', now() - interval '91 days' from public.ngos where owner_id = $1", [otherNgo]);
  await auth.query("select auth.clean_up()");
  expect(await one(`select 1 from auth."user" where id = $1`, [forgotten])).toBeUndefined();
  expect(await one(`select 1 from auth.session where "userId" = $1`, [asha])).toBeUndefined();
  const files = async (id: string) => (await one("select count(*)::int as n from public.ngo_documents d join public.ngos n on n.id = d.ngo_id where n.owner_id = $1", [id])).n;
  expect([await files(ngo), await files(otherNgo)]).toEqual([1, 0]);
});

test("after login a link can only lead to our own pages", () => {
  const id = "3f2a91bc-07de-45a1-8c11-0123456789ab";
  for (const good of [
    "/events", `/events/${id}`, "/my-events", "/my-hours", "/account/volunteer",
    "/report", `/report?event=${id}`, `/report?ngo=${id}`, `/report?volunteer=${id}`, `/report?event=${id}&kind=attendance`,
    "/ngo", "/ngo/details", "/ngo/contact", "/ngo/documents", "/ngo/events", "/ngo/events/new", `/ngo/events/new?copy=${id}`,
    `/ngo/events/${id}`, `/ngo/events/${id}/edit`, `/ngo/events/${id}/attendance`, `/ngo/events/${id}/volunteers`, `/ngo/events/${id}/print`,
    "/admin", "/admin/reports", `/admin/events/${id}`, `/admin/ngos/${id}`,
  ]) {
    expect(safeNext(good)).toBe(good);
  }
  // A query we do not know is dropped, and the page stays.
  expect(safeNext("/report?event=x")).toBe("/report");
  expect(safeNext(`/events/${id}?next=//evil.example`)).toBe(`/events/${id}`);
  for (const bad of [
    "https://evil.example", "https://evil.example/events", "//evil.example", "//evil.example?/events", "/\\evil.example", "/%2f%2fevil.example", "%2f%2fevil.example",
    `/events/${id}/../../x`, `/events/${id}\n`, "/events?\n", "/events/x", `/events/${id.toUpperCase()}`, `/ngo/events/${id}/other`, "/admin/log", "/login", "/api/my-data",
    "/", "", ["/report"], undefined, null,
  ]) {
    expect(safeNext(bad)).toBe("/account");
  }
});
