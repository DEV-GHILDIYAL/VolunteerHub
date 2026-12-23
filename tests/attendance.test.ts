import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clockOf, formatHours, momentFor } from "../lib/hours";

const app = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngo, otherNgo, admin, asha, kabir] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const people = [ngo, otherNgo, admin, asha, kabir];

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

/** An event that began `ago` hours ago, on one Indian day, with these people confirmed. Returns its id and theirs. */
async function pastEvent(who: string[], { ago = 5, length = 4, by = ngo, days = 0 } = {}) {
  const { rows } = await owner.query(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages,
       status, approved_at, published_at)
     select n.id, 'Clean Miramar beach', 'Environment', repeat('a', 50), repeat('a', 50), s, s + $3 * interval '1 hour', s, 'online', 50, 'instant', 18, '{}',
       'published', now(), now()
     from public.ngos n, (select date_trunc('minute', now()) - $2 * interval '1 hour' - $4 * interval '1 day' as s) t where n.owner_id = $1 returning id`,
    [by, ago, length, days],
  );
  const id = rows[0].id as string;
  await owner.query("insert into public.event_private values ($1, 'Ravi', '+919876543210', 'https://meet.example.org')", [id]);
  const applications: string[] = [];
  for (const person of who) {
    const added = await owner.query(
      "insert into public.applications (event_id, user_id, status, confirmed_at) values ($1, $2, 'confirmed', now() - interval '9 days') returning id",
      [id, person],
    );
    applications.push(added.rows[0].id);
  }
  return [id, ...applications] as [string, string, string];
}
/** Hours after the start of the event. */
async function mark(by: string, application: string, from: number | null, to: number | null, absent = false) {
  const { rows } = await owner.query("select e.starts_at from public.applications a join public.events e on e.id = a.event_id where a.id = $1", [application]);
  const at = (hours: number | null) => hours === null ? null : new Date(rows[0].starts_at.getTime() + hours * 3600_000);
  return as(by, "select public.mark_attendance($1, $2, $3, $4)", [application, at(from), at(to), absent]);
}
const submit = async (by: string, id: string) => (await as<{ n: number }>(by, "select public.submit_attendance($1) as n", [id]))[0]!.n;
const minutes = async (application: string) => (await owner.query("select public.minutes_of($1) as m", [application])).rows[0].m;
const ledger = async (application: string) =>
  (await owner.query("select minutes, reason from public.reward_ledger where application_id = $1 order by id", [application])).rows.map((row) => `${row.reason} ${row.minutes}`);
const codeOf = async (user: string, where: string) => (await owner.query(`select code from public.certificates where user_id = $1 and ${where}`, [user])).rows[0]?.code;
const check = async (code: string) => (await as<Record<string, unknown>>("", "select * from public.check_certificate($1)", [code]))[0];
const status = async (application: string) => (await owner.query("select status from public.applications where id = $1", [application])).rows[0].status;

beforeAll(async () => {
  await Promise.all([auth.connect(), owner.connect()]);
  await owner.query(
    `insert into auth."user" (id, name, email, "dateOfBirth") select id, 'Asha Rao', id || '@example.test', '1990-01-01' from unnest($1::text[]) as id`,
    [people],
  );
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
beforeEach(async () => {
  await owner.query("delete from public.ngos where owner_id = any($1)", [people]);
  await owner.query("delete from public.certificates where user_id = any($1)", [people]);
  await owner.query("delete from auth.mail where user_id = any($1)", [people]);
  await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description,
       contact_phone, status, submitted_at, verified_until)
     select id, 'Beach Trust', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Address', '{Health}', 'Runs clinics',
       '9876543210', 'verified', now(), public.today() + 90 from unnest($1::text[]) as id`,
    [[ngo, otherNgo]],
  );
});
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [people]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [people]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

test("submitting a list twice, even at once, gives the hours once", async () => {
  const [id, a] = await pastEvent([asha]);
  await mark(ngo, a, 0, 2.1);
  expect(await minutes(a)).toBe(0);
  const results = await Promise.all([submit(ngo, id), submit(ngo, id), submit(ngo, id)]);
  expect(results.sort()).toEqual([0, 0, 1]);
  expect(await ledger(a)).toEqual(["attended 120"]);
  await expect(
    owner.query("insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) values ($1, $2, 60, 'attended', now(), $3)", [asha, a, ngo]),
  ).rejects.toThrow(/reward_once/);
  await expect(owner.query("update public.reward_ledger set minutes = 600 where application_id = $1", [a])).rejects.toThrow("LEDGER_IS_FINAL");
});

test("time counts only inside the event, in steps of 15 minutes, from 30 minutes on", async () => {
  const [id, a, b] = await pastEvent([asha, kabir]);
  await mark(ngo, a, -0.5, 4.5);
  await mark(ngo, b, 1, 1.45);
  await submit(ngo, id);
  expect(await minutes(a)).toBe(240);
  expect(await minutes(b)).toBe(0);
  expect(await status(b)).toBe("attended");
  expect(await codeOf(kabir, `application_id = '${b}'`)).toBeUndefined();
});

test("one day gives 6 hours at most, over all events", async () => {
  // Both start on the same Indian day, whatever the time is now.
  const [first, a] = await pastEvent([asha], { ago: 5, length: 5 });
  const [second, b] = await pastEvent([asha], { by: otherNgo });
  await owner.query("alter table public.events disable trigger user");
  await owner.query(
    `update public.events set starts_at = t.s + case when id = $1 then interval '0' else interval '5 hours' end,
       ends_at = t.s + case when id = $1 then interval '5 hours' else interval '9 hours' end, closes_at = t.s - interval '1 day'
     from (select ((now() at time zone 'Asia/Kolkata')::date - 1 + time '08:00') at time zone 'Asia/Kolkata' as s) t where id in ($1, $2)`,
    [first, second],
  );
  await owner.query("alter table public.events enable trigger user");
  await mark(ngo, a, 0, 5);
  await mark(otherNgo, b, 0, 4);
  await submit(ngo, first);
  await submit(otherNgo, second);
  expect([await minutes(a), await minutes(b)]).toEqual([300, 60]);
});

test("a mistake is fixed with a new entry, and the old one stays", async () => {
  const [id, a] = await pastEvent([asha]);
  await mark(ngo, a, 0, 4);
  await submit(ngo, id);
  await mark(ngo, a, 0, 3);
  await submit(ngo, id);
  await mark(ngo, a, null, null, true);
  await submit(ngo, id);
  expect(await ledger(a)).toEqual(["attended 240", "corrected -60", "corrected -180"]);
  expect(await status(a)).toBe("no_show");
  expect((await check(await codeOf(asha, `application_id = '${a}'`)))!.valid).toBe(false);
  await mark(ngo, a, 0, 1);
  await submit(ngo, id);
  expect(await minutes(a)).toBe(60);
});

test("wrong or impossible times are refused", async () => {
  const [id, a] = await pastEvent([asha]);
  await expect(mark(ngo, a, 2, 1)).rejects.toThrow("WRONG_TIMES");
  await expect(mark(ngo, a, 1, 2, true)).rejects.toThrow("WRONG_TIMES");
  await expect(mark(ngo, a, -2, 1)).rejects.toThrow("OUTSIDE_EVENT");
  await expect(mark(ngo, a, 1, 6)).rejects.toThrow("OUTSIDE_EVENT");
  const [, running] = await pastEvent([kabir], { ago: 1 });
  await expect(mark(ngo, running, 0, 3)).rejects.toThrow("OUTSIDE_EVENT");
  await mark(ngo, a, 1, null);
  await expect(submit(ngo, id)).rejects.toThrow("LEFT_MISSING");
  await mark(ngo, a, 1, 2);
  const [, elsewhere] = await pastEvent([asha], { by: otherNgo });
  await expect(mark(otherNgo, elsewhere, 1.5, 3)).rejects.toThrow("ELSEWHERE");
  await mark(otherNgo, elsewhere, 2.5, 3);
});

test("the list opens an hour before the event and closes 72 hours after it", async () => {
  const [late, a] = await pastEvent([asha], { days: 4 });
  await expect(mark(ngo, a, 0, 1)).rejects.toThrow("ATTENDANCE_CLOSED");
  await expect(submit(ngo, late)).rejects.toThrow("ATTENDANCE_CLOSED");
  const [, early] = await pastEvent([asha], { ago: -2 });
  await expect(mark(ngo, early, 0, null)).rejects.toThrow("ATTENDANCE_CLOSED");
  // Nobody becomes a no-show because the NGO forgot.
  expect(await status(a)).toBe("confirmed");
});

test("only the NGO of the event marks and submits, and nobody writes hours directly", async () => {
  const [id, a] = await pastEvent([asha]);
  for (const stranger of ["", asha, otherNgo, admin]) {
    await expect(mark(stranger, a, 0, 1)).rejects.toThrow("NOT_ALLOWED");
    await expect(submit(stranger, id)).rejects.toThrow("NOT_ALLOWED");
  }
  await expect(as(asha, "insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) values ($1, $2, 600, 'attended', now(), $1)", [asha, a])).rejects.toThrow(/permission denied/);
  await expect(as(asha, "insert into public.certificates (user_id, milestone) values ($1, 50)", [asha])).rejects.toThrow(/permission denied/);
  await expect(as(ngo, "select * from public.attendance")).rejects.toThrow(/permission denied/);
  await expect(as(ngo, "select public.open_attendance($1)", [id])).rejects.toThrow(/permission denied/);
  await mark(ngo, a, 0, 1);
  await submit(ngo, id);
  expect(await as(asha, "select minutes from public.reward_ledger")).toEqual([{ minutes: 60 }]);
  for (const stranger of ["", kabir, ngo, admin]) {
    expect(await as(stranger, "select 1 from public.reward_ledger")).toEqual([]);
    expect(await as(stranger, "select 1 from public.certificates")).toEqual([]);
  }
  await owner.query("update public.ngos set status = 'suspended' where owner_id = $1", [ngo]);
  await expect(submit(ngo, id)).rejects.toThrow("NOT_ALLOWED");
});

test("a certificate says who, what, when and how long, and nothing private", async () => {
  const [id, a] = await pastEvent([asha]);
  await mark(ngo, a, 0, 2);
  await submit(ngo, id);
  const code = await codeOf(asha, `application_id = '${a}'`);
  expect(code).toMatch(/^[0-9A-F]{16}$/);
  const shown = await check(code);
  expect(shown).toMatchObject({ name: "Asha Rao", title: "Clean Miramar beach", ngos: ["Beach Trust"], minutes: 120, valid: true });
  expect(JSON.stringify(shown)).not.toMatch(/@|1990|98765/);
  expect(shown).not.toHaveProperty("user_id");
  expect(await check("0000000000000000")).toBeUndefined();
});

test("milestone certificates come at 15 and 50 hours, once, and end when hours are taken back", async () => {
  // 14 hours from before.
  const [, o] = await pastEvent([asha], { days: 20 });
  await owner.query("insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) values ($1, $2, 840, 'attended', '2026-01-01', $3)", [asha, o, otherNgo]);
  const [id, a, b] = await pastEvent([asha, kabir]);
  await mark(ngo, a, 0, 0.75);
  await submit(ngo, id);
  expect(await codeOf(asha, "milestone = 15")).toBeUndefined();
  await mark(ngo, a, 0, 1);
  await submit(ngo, id);
  const code = await codeOf(asha, "milestone = 15");
  expect(await check(code)).toMatchObject({ milestone: 15, title: null, valid: true });
  expect(await codeOf(asha, "milestone = 50")).toBeUndefined();

  await expect(as(ngo, "select public.revoke_hours($1, null, 'x')", [id])).rejects.toThrow("NOT_ALLOWED");
  await expect(as(admin, "select public.revoke_hours($1, null, ' ')", [id])).rejects.toThrow("REVOKE_REASON_REQUIRED");
  await mark(ngo, b, 1, null);
  await as(admin, "select public.revoke_hours($1, null, 'The event did not happen')", [id]);
  expect(await minutes(a)).toBe(0);
  expect((await check(code))!.valid).toBe(false);
  expect((await check(await codeOf(asha, `application_id = '${a}'`)))!.valid).toBe(false);
  await expect(mark(ngo, a, 0, 2)).rejects.toThrow("HOURS_REVOKED");
  await submit(ngo, id);
  expect(await minutes(a)).toBe(0);
  await expect(as(admin, "select public.revoke_hours($1, null, 'Again')", [id])).rejects.toThrow("NO_HOURS");
});

test("only people who attended give feedback, once, and the NGO reads it without a name", async () => {
  const [id, a, b] = await pastEvent([asha, kabir]);
  const say = (user: string, rating: number) => as(user, "select public.give_feedback($1, $2, 'Bring more water')", [id, rating]);
  await expect(say(asha, 5)).rejects.toThrow("FEEDBACK_CLOSED");
  await mark(ngo, a, 0, 2);
  await mark(ngo, b, null, null, true);
  await submit(ngo, id);
  await say(asha, 4);
  await expect(say(asha, 1)).rejects.toThrow("FEEDBACK_CLOSED");
  await expect(say(kabir, 1)).rejects.toThrow("FEEDBACK_CLOSED");
  for (const reader of [ngo, admin]) expect(await as(reader, "select * from public.event_feedback($1)", [id])).toEqual([{ rating: 4, comment: "Bring more water" }]);
  for (const stranger of ["", asha, otherNgo]) expect(await as(stranger, "select * from public.event_feedback($1)", [id])).toEqual([]);
  await expect(as(ngo, "select * from public.feedback")).rejects.toThrow(/permission denied/);
});

test("the NGO is reminded of a forgotten list twice, and never after it is done", async () => {
  const [id, a] = await pastEvent([asha], { ago: 6 });
  const reminded = async () => {
    await auth.query("select auth.queue_reminders()");
    return (await owner.query("delete from auth.mail where event_id = $1 and kind = 'attendance' returning user_id", [id])).rows;
  };
  expect(await reminded()).toEqual([{ user_id: ngo }]);
  expect(await reminded()).toEqual([]);
  await owner.query("update public.events set closes_at = now() - interval '54 hours', starts_at = now() - interval '54 hours', ends_at = now() - interval '50 hours' where id = $1", [id]);
  expect(await reminded()).toEqual([{ user_id: ngo }]);
  expect(await reminded()).toEqual([]);
  await owner.query("update public.events set attendance_reminded = 0 where id = $1", [id]);
  await mark(ngo, a, 0, 2);
  await submit(ngo, id);
  expect(await reminded()).toEqual([]);
});

test("times typed as a clock land on the right day", () => {
  // 10 pm to 2 am in India.
  const event = { starts_at: new Date("2027-01-09T16:30:00Z"), ends_at: new Date("2027-01-09T20:30:00Z") };
  expect(momentFor(event, "22:15")?.toISOString()).toBe("2027-01-09T16:45:00.000Z");
  expect(momentFor(event, "01:30")?.toISOString()).toBe("2027-01-09T20:00:00.000Z");
  expect(momentFor(event, "12:00")).toBeUndefined();
  expect(momentFor(event, "99:00")).toBeUndefined();
  expect(clockOf(new Date("2027-01-09T20:00:00Z"))).toBe("01:30");
  expect([formatHours(0), formatHours(45), formatHours(60), formatHours(135)]).toEqual(["0 hours", "45 minutes", "1 hour", "2 hours 15 minutes"]);
});
