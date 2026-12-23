import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { fromIndia, parseEvent, parseFilters, toIndia } from "../lib/event";
import { InputError } from "../lib/ngo";

const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngoA, ngoB, admin] = [randomUUID(), randomUUID(), randomUUID()];
const people = [ngoA, ngoB, admin];

const HOUR = 3600_000;
const inHours = (hours: number) => toIndia(new Date(Date.now() + hours * HOUR));

function form(changes: Record<string, string | null> = {}) {
  const data = new FormData();
  const values: Record<string, string | null> = {
    title: "Clean Miramar beach", cause: "Environment", mode: "in_person",
    description: "The beach fills with plastic after every weekend, and turtles nest here.",
    work: "Pick up plastic along two kilometres of sand and sort it into bags.",
    starts_at: inHours(72), ends_at: inHours(75), closes_at: "", venue: "Miramar circle", city: "Panaji", state: "Goa", pin: "403001",
    map_url: "", capacity: "30", join_type: "instant", minimum_age: "18", risks: "Sun and sharp waste", first_aid: "Kit with Ravi",
    women_facilities: "Public toilet at the circle", bring: "", provided: "", accessibility: "",
    coordinator_name: "Ravi", coordinator_phone: "+91 98765 43210",
    ...changes,
  };
  for (const [name, value] of Object.entries(values)) if (value !== null) data.append(name, value);
  return data;
}

/** Runs as this person and commits, like lib/db.ts does. */
async function as<T extends pg.QueryResultRow>(user: string, sql: string, values: unknown[] = []) {
  await app.query("begin");
  try {
    await app.query("select set_config('app.user_id', $1, true)", [user]);
    const result = await app.query<T>(sql, values);
    await app.query("commit");
    return result;
  } catch (error) {
    await app.query("rollback");
    throw error;
  }
}

const save = async (user: string, id: string | null = null, changes = {}) =>
  (await as<{ id: string; tell: string[] | null }>(user, "select * from public.save_event($1, $2)", [id, JSON.stringify(parseEvent(form(changes)))])).rows[0]!;
const publish = async (user: string, id: string) => (await as<{ ids: string[] | null }>(user, "select public.publish_event($1) as ids", [id])).rows[0]!.ids;
const status = async (id: string) => (await owner.query("select status from public.events where id = $1", [id])).rows[0]?.status;
const seen = async (user: string, id: string) => (await as(user, "select id from public.events where id = $1", [id])).rowCount === 1;
const privateSeen = async (user: string, id: string) => (await as(user, "select 1 from public.event_private where event_id = $1", [id])).rowCount === 1;
async function review(by: string, id: string, decision: string, reason: string | null = "Because", version?: string) {
  const { rows } = await owner.query("select sent_at::text as version from public.events where id = $1", [id]);
  return as(by, "select public.review_event($1, $2, $3, $4)", [id, version ?? rows[0].version, decision, reason]);
}
const trusted = (user: string) =>
  owner.query(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age,
       languages, status, approved_at, published_at, created_at)
     select n.id, 'An older event', 'Health', repeat('a', 50), repeat('a', 50), now() - interval '9 days', now() - interval '9 days' + interval '1 hour',
       now() - interval '9 days', 'online', 5, 'instant', 18, '{}', 'published', now(), now(), now() - interval '20 days'
     from public.ngos n, generate_series(1, 3) where n.owner_id = $1`,
    [user],
  );

beforeAll(async () => {
  await Promise.all([app.connect(), owner.connect()]);
  for (const id of people) {
    await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Test', $2, '1990-01-01')`, [id, `${id}@example.test`]);
  }
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
beforeEach(async () => {
  await owner.query("delete from public.ngos where owner_id = any($1)", [people]);
  await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description,
       contact_phone, status, submitted_at, verified_until)
     select id, 'Test NGO', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Secret address', '{Health}', 'Runs clinics',
       '9876543210', 'verified', now(), public.today() + 90 from unnest($1::text[]) as id`,
    [people],
  );
});
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [people]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [people]);
  await Promise.all([app.end(), owner.end()]);
});

test("visitors see a new NGO's event only after an admin approves it", async () => {
  const { id } = await save(ngoA);
  for (const person of ["", ngoB, admin]) expect(await seen(person, id)).toBe(false);
  expect(await publish(ngoA, id)).toContain(admin);
  expect(await seen("", id)).toBe(false);
  expect(await seen(ngoB, id)).toBe(false);
  expect(await seen(admin, id)).toBe(true);

  await expect(review(ngoA, id, "approved")).rejects.toThrow("NOT_ALLOWED");
  await expect(review(ngoB, id, "approved")).rejects.toThrow("NOT_ALLOWED");
  await expect(review(admin, id, "approved", null, "2020-01-01")).rejects.toThrow("CHANGED");
  await review(admin, id, "approved", null);
  expect(await seen("", id)).toBe(true);
});

test("the coordinator and the meeting link stay with the NGO and the admins", async () => {
  const { id } = await save(ngoA, null, { mode: "online", meeting_url: "https://meet.example.org/abc" });
  expect(await privateSeen(admin, id)).toBe(false);
  await publish(ngoA, id);
  await review(admin, id, "approved");
  expect(await privateSeen(ngoA, id)).toBe(true);
  expect(await privateSeen(admin, id)).toBe(true);
  expect(await privateSeen("", id)).toBe(false);
  expect(await privateSeen(ngoB, id)).toBe(false);
});

test("events disappear when the NGO is no longer verified, and stay when its approval runs out", async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await review(admin, id, "approved");
  await owner.query("update public.ngos set verified_until = public.today() - 1 where owner_id = $1", [ngoA]);
  expect(await seen("", id)).toBe(true);
  await expect(save(ngoA)).rejects.toThrow("NGO_NOT_VERIFIED");
  await expect(save(ngoA, id)).rejects.toThrow("NGO_NOT_VERIFIED");
  for (const state of ["suspended", "draft", "rejected"]) {
    await owner.query("update public.ngos set status = $2 where owner_id = $1", [ngoA, state]);
    expect(await seen("", id)).toBe(false);
    await expect(save(ngoA, id)).rejects.toThrow("NGO_NOT_VERIFIED");
  }
});

test("visitors never see the private details of an NGO", async () => {
  const { rows } = await owner.query("select id from public.ngos where owner_id = $1", [ngoA]);
  const shown = await as("", "select * from public.public_ngo($1)", [rows[0].id]);
  expect(JSON.stringify(shown.rows)).toContain("Test NGO");
  expect(JSON.stringify(shown.rows)).not.toMatch(/Secret|9876543210|owner/);
  expect((await as("", "select id from public.ngos")).rowCount).toBe(0);
  await owner.query("update public.ngos set status = 'submitted' where owner_id = $1", [ngoA]);
  expect((await as("", "select * from public.public_ngo($1)", [rows[0].id])).rowCount).toBe(0);
});

test("after three approved events an NGO publishes without a check", async () => {
  await trusted(ngoA);
  const { id } = await save(ngoA);
  expect(await publish(ngoA, id)).toBe(null);
  expect(await seen("", id)).toBe(true);
  expect((await save(ngoA, id, { title: "Clean Caranzalem beach" })).tell).toBe(null);
  expect(await status(id)).toBe("published");
});

test("a new NGO cannot get an event approved and then rewrite it", async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  const { rows } = await owner.query("select sent_at::text as version from public.events where id = $1", [id]);
  await save(ngoA, id, { title: "A different text now" });
  await expect(review(admin, id, "approved", null, rows[0].version)).rejects.toThrow("CHANGED");
  await review(admin, id, "approved");
  expect((await save(ngoA, id, { title: "Changed once again" })).tell).toContain(admin);
  expect(await status(id)).toBe("submitted");
  expect(await seen("", id)).toBe(false);
});

test("a returned event is checked again, even from an NGO we trust", async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await expect(review(admin, id, "returned", " ")).rejects.toThrow("REASON_REQUIRED");
  await review(admin, id, "returned", "This is a home");
  await trusted(ngoA);
  expect(await publish(ngoA, id)).toContain(admin);
});

test("an admin can hide an event and show it again, but not decide about their own", async () => {
  await trusted(ngoA);
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await review(admin, id, "suspended");
  expect(await seen("", id)).toBe(false);
  await expect(save(ngoA, id)).rejects.toThrow("EVENT_CLOSED");
  await expect(publish(ngoA, id)).rejects.toThrow("EVENT_CLOSED");
  await expect(as(ngoA, "select public.cancel_event($1, 'x')", [id])).rejects.toThrow("EVENT_CLOSED");
  const again = await save(ngoA);
  expect(await publish(ngoA, again.id)).toContain(admin);
  await review(admin, id, "reinstated");
  expect(await seen("", id)).toBe(true);
  const own = await save(admin);
  await publish(admin, own.id);
  await expect(review(admin, own.id, "approved")).rejects.toThrow("OWN_NGO");
});

test("an admin can hide a cancelled event, and it stays cancelled when shown again", async () => {
  await trusted(ngoA);
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await as(ngoA, "select public.cancel_event($1, 'Pay here instead')", [id]);
  expect(await seen("", id)).toBe(true);
  await review(admin, id, "suspended");
  expect(await seen("", id)).toBe(false);
  await review(admin, id, "reinstated");
  expect((await as("", "select status, status_reason from public.events where id = $1", [id])).rows).toEqual([{ status: "cancelled", status_reason: null }]);
});

test("nobody can touch an event of another NGO or skip the functions", async () => {
  const { id } = await save(ngoA);
  await expect(save(ngoB, id)).rejects.toThrow("EVENT_CLOSED");
  await expect(publish(ngoB, id)).rejects.toThrow("EVENT_CLOSED");
  await expect(as(ngoB, "select public.cancel_event($1, 'x')", [id])).rejects.toThrow("EVENT_CLOSED");
  expect((await as(ngoB, "delete from public.events where id = $1", [id])).rowCount).toBe(0);
  await expect(as(ngoA, "update public.events set status = 'published'")).rejects.toThrow(/permission denied/);
  await expect(as(ngoA, "select public.ngo_is_new($1)", [id])).rejects.toThrow(/permission denied/);
  await expect(save("")).rejects.toThrow("NGO_NOT_VERIFIED");
  expect((await as(ngoA, "delete from public.events where id = $1", [id])).rowCount).toBe(1);
});

test("a published event is cancelled with a reason, never deleted", async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await review(admin, id, "approved");
  expect((await as(ngoA, "delete from public.events where id = $1", [id])).rowCount).toBe(0);
  await expect(as(ngoA, "select public.cancel_event($1, ' ')", [id])).rejects.toThrow("CANCEL_REASON_REQUIRED");
  await as(ngoA, "select public.cancel_event($1, 'Heavy rain')", [id]);
  expect((await as("", "select status, status_reason, reason_public from public.events where id = $1", [id])).rows).toEqual([
    { status: "cancelled", status_reason: "Heavy rain", reason_public: false },
  ]);
  await expect(save(ngoA, id)).rejects.toThrow("EVENT_CLOSED");

  const unseen = await save(ngoA);
  await publish(ngoA, unseen.id);
  await as(ngoA, "select public.cancel_event($1, 'No need')", [unseen.id]);
  expect(await seen("", unseen.id)).toBe(false);
});

test("a new NGO is limited to 5 events a day and 3 coming ones", async () => {
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push((await save(ngoA)).id);
  await as(ngoA, "delete from public.events where id = $1", [ids[4]]);
  await expect(save(ngoA)).rejects.toThrow("TOO_MANY_TODAY");
  for (const id of ids.slice(0, 3)) await publish(ngoA, id);
  await expect(publish(ngoA, ids[3]!)).rejects.toThrow("TOO_MANY_LIVE");
});

test("the event form refuses what makes no sense", () => {
  const wrong: Record<string, string | null>[] = [
    { title: "Too short" }, { work: "Clean" }, { cause: "Politics" }, { mode: "constructor" }, { starts_at: inHours(-1) },
    { ends_at: inHours(71) }, { ends_at: inHours(97) }, { closes_at: inHours(73) }, { starts_at: "2027-02-30T10:00" },
    { starts_at: inHours(24 * 400), ends_at: inHours(24 * 400 + 1) }, { capacity: "0" }, { capacity: "1e3" }, { minimum_age: "17" },
    { pin: "012345" }, { venue: "" }, { risks: "" }, { coordinator_phone: "call me" },
    { map_url: "https://maps.google.com.evil.example/x" }, { map_url: "https://www.google.com/url?q=https://evil.example" },
    { map_url: "https://maps.google.com/url?q=https://evil.example" }, { title: "\u200D".repeat(12) }, { risks: "\u3164" }, { first_aid: "\u2800" },
    { map_url: "javascript:alert(1)" }, { mode: "online" }, { mode: "online", meeting_url: "http://meet.example.org" },
    { mode: "online", meeting_url: "https://user:pass@meet.example.org" },
  ];
  for (const change of wrong) expect(() => parseEvent(form(change)), JSON.stringify(change)).toThrow(InputError);
});

test("the event form keeps India time and leaves out what does not fit the mode", () => {
  expect(fromIndia("2027-01-10T06:30", "Start").toISOString()).toBe("2027-01-10T01:00:00.000Z");
  const parsed = parseEvent(form());
  expect(parsed.starts_at.getTime() - parsed.closes_at.getTime()).toBe(2 * HOUR);
  expect(parseEvent(form({ map_url: "https://maps.app.goo.gl/abc" })).map_url).toBe("https://maps.app.goo.gl/abc");
  expect(parseEvent(form({ map_url: "https://maps.google.com/?q=15.4,73.8" })).map_url).toBe("https://maps.google.com/?q=15.4,73.8");
  expect(parseEvent(form({ mode: "online", meeting_url: "https://meet.example.org/a" }))).toMatchObject({ venue: null, pin: null, risks: null });
  expect(parsed.meeting_url).toBe(null);
});

test("filters from the address bar are cleaned", () => {
  expect(parseFilters({ cause: "Politics", city: ["a", "b"], mode: "toString", from: "2027-13-40", page: "-1" })).toEqual({ page: 1 });
  expect(parseFilters({ cause: "Health", city: " Pune ", mode: "online", from: "2027-01-10", page: "3" })).toEqual({
    cause: "Health", city: "Pune", mode: "online", from: "2027-01-10", page: 3,
  });
});
