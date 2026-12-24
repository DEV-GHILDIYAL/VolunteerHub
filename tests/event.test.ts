import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { calendarFile } from "../lib/calendar";
import { fromIndia, parseEvent, parseFilters, toIndia, placeNames } from "../lib/event";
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

const row = async (id: string) => (await owner.query("select *, p.proposed_at::text as proposed_at_text from public.events e join public.event_private p on p.event_id = e.id where e.id = $1", [id])).rows[0];
/** Like the edit form: what is not in `changes` is saved as it was, and with the version that was opened. */
async function save(user: string, id: string | null = null, changes = {}, version?: number) {
  const now = id ? await row(id) : undefined;
  const times = now && { starts_at: toIndia(now.starts_at), ends_at: toIndia(now.ends_at), closes_at: toIndia(now.closes_at) };
  const event = { ...parseEvent(form({ ...times, ...changes }), new Date(), now), version: version ?? now?.version };
  return (await as<{ id: string; tell: string[] | null }>(user, "select * from public.save_event($1, $2)", [id, JSON.stringify(event)])).rows[0]!;
}
const publish = async (user: string, id: string) => (await as<{ ids: string[] | null }>(user, "select public.publish_event($1) as ids", [id])).rows[0]!.ids;
const approved = async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await review(admin, id, "approved", null);
  return id;
};
const titleFor = async (user: string, id: string) => (await as(user, "select title from public.events where id = $1", [id])).rows[0]?.title;
const status = async (id: string) => (await owner.query("select status from public.events where id = $1", [id])).rows[0]?.status;
const seen = async (user: string, id: string) => (await as(user, "select id from public.events where id = $1", [id])).rowCount === 1;
const privateSeen = async (user: string, id: string) => (await as(user, "select 1 from public.event_private where event_id = $1", [id])).rowCount === 1;
async function review(by: string, id: string, decision: string, reason: string | null = "Because", version?: string) {
  const { rows } = await owner.query("select coalesce(proposed_at, sent_at)::text as version from public.events e join public.event_private p on p.event_id = e.id where e.id = $1", [id]);
  return as(by, "select public.review_event($1, $2, $3, $4)", [id, version ?? rows[0].version, decision, reason]);
}
/** Three events took place, and one person was recorded at each. */
const trusted = (user: string) =>
  owner.query(
    `with old as (insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age,
       languages, status, approved_at, published_at, created_at)
     select n.id, 'An older event', 'Health', repeat('a', 50), repeat('a', 50), now() - interval '9 days', now() - interval '9 days' + interval '1 hour',
       now() - interval '9 days', 'online', 5, 'instant', 18, '{}', 'published', now(), now(), now() - interval '20 days'
     from public.ngos n, generate_series(1, 3) where n.owner_id = $1 returning id)
     insert into public.applications (event_id, user_id, status) select id, $2, 'attended' from old`,
    [user, admin],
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

test("three approved events that nobody came to do not make an NGO trusted", async () => {
  for (let i = 0; i < 3; i++) await as(ngoA, "select public.cancel_event($1, 'Rain')", [await approved()]);
  const { id } = await save(ngoA);
  expect(await publish(ngoA, id)).toContain(admin);
  expect(await status(id)).toBe("submitted");
  // Nor do three that ran while nobody was there.
  await trusted(ngoA);
  await owner.query("update public.events set took_place = false where title = 'An older event'");
  const other = await save(ngoA);
  expect(await publish(ngoA, other.id)).toContain(admin);
});

test("an NGO stays trusted when a volunteer deletes the account", async () => {
  await trusted(ngoA);
  await owner.query("delete from public.applications where user_id = $1", [admin]);
  expect(await publish(ngoA, (await save(ngoA)).id)).toBe(null);
});

test("a new time is refused when it is too late for it", async () => {
  const id = await approved();
  await save(ngoA, id, { starts_at: inHours(50), ends_at: inHours(52) });
  // The admin reads it after the new start has passed.
  await owner.query("update public.event_private set proposed = proposed || jsonb_build_object('starts_at', now() - interval '1 hour') where event_id = $1", [id]);
  await expect(review(admin, id, "approved")).rejects.toThrow("CHANGE_TOO_LATE");
  await review(admin, id, "returned", "Too late");
  expect((await row(id)).starts_at.getTime()).toBeGreaterThan(Date.now());
});

test("after three events that took place an NGO publishes without a check", async () => {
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
  expect((await save(ngoA, id, { title: "Changed once again", provided: "Pay 500 to this number" })).tell).toContain(admin);
  // Everyone still sees the text that an admin has read, and nobody outside learns of the other one.
  expect(await titleFor("", id)).toBe("A different text now");
  expect(await privateSeen("", id)).toBe(false);
  expect(await privateSeen(ngoB, id)).toBe(false);
  const old = (await row(id)).proposed_at_text;
  await save(ngoA, id, { title: "Changed a third time" });
  await expect(review(admin, id, "approved", null, old)).rejects.toThrow("CHANGED");
  await expect(review(admin, id, "approved", null, rows[0].version)).rejects.toThrow("CHANGED");
  await expect(review(ngoB, id, "approved")).rejects.toThrow("NOT_ALLOWED");
  await review(admin, id, "approved", null);
  expect(await titleFor("", id)).toBe("Changed a third time");
  expect(await row(id)).toMatchObject({ status: "published", proposed: null, proposed_at: null });
  await expect(review(admin, id, "approved")).rejects.toThrow("CHANGED");
});

test("a new NGO corrects a phone number or the number of places without a check", async () => {
  const id = await approved();
  expect((await save(ngoA, id, { coordinator_phone: "9000000000", capacity: "40" })).tell).toBe(null);
  expect(await row(id)).toMatchObject({ coordinator_phone: "9000000000", capacity: 40, proposed: null });
  // Together with a text that needs a check, only the text waits.
  await save(ngoA, id, { coordinator_phone: "9111111111", venue: "Caranzalem circle" });
  expect(await row(id)).toMatchObject({ coordinator_phone: "9111111111", venue: "Miramar circle", proposed_move: true });
  // Saving the old text again takes the change back.
  expect((await save(ngoA, id, { coordinator_phone: "9111111111" })).tell).toBe(null);
  expect(await row(id)).toMatchObject({ proposed: null, proposed_at: null, proposed_move: false });
});

test("a returned change leaves the event as it is and keeps the text for the NGO", async () => {
  const id = await approved();
  await save(ngoA, id, { venue: "Behind my house" });
  await expect(review(admin, id, "returned", " ")).rejects.toThrow("REASON_REQUIRED");
  await review(admin, id, "returned", "This is a home");
  expect(await row(id)).toMatchObject({ status: "published", venue: "Miramar circle", change_answer: "This is a home", proposed_at: null, proposed_move: false });
  expect((await row(id)).proposed.venue).toBe("Behind my house");
  await save(ngoA, id, { venue: "Caranzalem circle" });
  expect(await row(id)).toMatchObject({ change_answer: null, proposed_move: true });
  // Hidden and shown again, the change still waits.
  await review(admin, id, "suspended");
  await review(admin, id, "reinstated");
  await review(admin, id, "approved", null);
  expect((await row(id)).venue).toBe("Caranzalem circle");
});

test("a new time is approved after joining has closed, but not after the start or after hours were given", async () => {
  const id = await approved();
  await save(ngoA, id, { starts_at: inHours(80), ends_at: inHours(83) });
  // The last time to join waits together with the start it belongs to.
  expect((await row(id)).starts_at.getTime() - (await row(id)).closes_at.getTime()).toBe(2 * HOUR);
  await owner.query("update public.events set closes_at = now() - interval '2 hours', starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id = $1", [id]);
  const { rows } = await owner.query("insert into public.applications (event_id, user_id, status) values ($1, $2, 'attended') returning id", [id, ngoB]);
  await expect(review(admin, id, "approved")).rejects.toThrow("HOURS_GIVEN");
  await owner.query("delete from public.applications where id = $1", [rows[0].id]);
  await expect(review(admin, id, "approved")).rejects.toThrow("CHANGE_TOO_LATE");
  await owner.query("update public.events set starts_at = now() + interval '1 hour', ends_at = now() + interval '2 hours' where id = $1", [id]);
  await review(admin, id, "approved", null);
  expect(toIndia((await row(id)).starts_at)).toBe(inHours(80));
  expect((await row(id)).starts_at.getTime() - (await row(id)).closes_at.getTime()).toBe(2 * HOUR);
});

test("the attendance list works while a change waits", async () => {
  const id = await approved();
  await save(ngoA, id, { title: "Clean the whole beach" });
  await owner.query("update public.events set closes_at = now() - interval '2 hours', starts_at = now() - interval '2 hours', ends_at = now() - interval '1 minute' where id = $1", [id]);
  const { rows } = await owner.query("insert into public.applications (event_id, user_id, status) values ($1, $2, 'confirmed') returning id", [id, ngoB]);
  await as(ngoA, "select public.mark_attendance($1, now() - interval '2 hours', now() - interval '1 minute', false, 0)", [rows[0].id]);
  expect((await as(ngoA, "select public.submit_attendance($1, $2) as n", [id, { [rows[0].id]: 1 }])).rows).toEqual([{ n: 1 }]);
  await review(admin, id, "approved", null);
  expect(await titleFor("", id)).toBe("Clean the whole beach");
});

test("a late first approval works until the start", async () => {
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  await owner.query("update public.events set closes_at = now() - interval '1 hour' where id = $1", [id]);
  await review(admin, id, "approved", null);
  // The NGO opens joining again by itself.
  expect((await save(ngoA, id, { closes_at: inHours(70) })).tell).toBe(null);
  const late = await save(ngoA);
  await publish(ngoA, late.id);
  await owner.query("update public.events set closes_at = now() - interval '1 hour', starts_at = now() - interval '1 minute', ends_at = now() + interval '1 hour' where id = $1", [late.id]);
  await expect(review(admin, late.id, "approved")).rejects.toThrow("EVENT_IN_PAST");
});

test("an old tab cannot put the old place back, and a phone number can change after joining has closed", async () => {
  await trusted(ngoA);
  const { id } = await save(ngoA);
  await publish(ngoA, id);
  const { version } = await row(id);
  await save(ngoA, id, { venue: "Caranzalem circle" });
  await expect(save(ngoA, id, { bring: "Water" }, version)).rejects.toThrow("EVENT_CHANGED");
  expect((await row(id)).venue).toBe("Caranzalem circle");
  await owner.query("update public.events set closes_at = now() - interval '1 hour' where id = $1", [id]);
  await save(ngoA, id, { coordinator_phone: "9000000000" });
  expect((await row(id)).coordinator_phone).toBe("9000000000");
  const draft = await save(ngoA);
  await owner.query("update public.events set closes_at = now() - interval '1 hour' where id = $1", [draft.id]);
  await expect(publish(ngoA, draft.id)).rejects.toThrow("EVENT_IN_PAST");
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
    { ends_at: inHours(71) }, { ends_at: inHours(93) }, { coordinator_name: "PAY Rs 500 first" }, { coordinator_name: "Look at evil.top" }, { coordinator_phone: "98765 4321" }, { closes_at: inHours(73) }, { starts_at: "2027-02-30T10:00" },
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

test("the last time to join moves with the start, unless someone chose a new one", () => {
  const before = { starts_at: fromIndia(inHours(72), "Start"), closes_at: fromIndia(inHours(60), "Last time to join") };
  const moved = (days: number) => {
    const { starts_at, closes_at } = parseEvent(form({ starts_at: inHours(72 + days * 24), ends_at: inHours(75 + days * 24), closes_at: inHours(60) }), new Date(), before);
    return (starts_at.getTime() - closes_at.getTime()) / HOUR;
  };
  expect([moved(0), moved(7), moved(-1)]).toEqual([12, 12, 12]);
  const chosen = parseEvent(form({ starts_at: inHours(96), ends_at: inHours(99), closes_at: inHours(90) }), new Date(), before);
  expect(toIndia(chosen.closes_at)).toBe(inHours(90));
  // Closing joining right now is fine for an event that exists.
  expect(() => parseEvent(form({ closes_at: inHours(-1) }))).toThrow(InputError);
  expect(toIndia(parseEvent(form({ closes_at: inHours(-1) }), new Date(), before).closes_at)).toBe(inHours(-1));
});

test("a title cannot hold an address, because it goes into emails", () => {
  for (const title of ["Win now at evil.example.com", "Look at bit.ly/abc today", "Write to a@b.example now", "See https://evil.example", "Visit www.evil page", "Pay on paytm.me today", "Pay on paytm．me today", "Prize at paytm-kyc.live now", "Look at еvil.рф today", "Look at evil.भारत today", "Go to http:/evil today"]) {
    expect(() => parseEvent(form({ title })), title).toThrow("Title cannot have a web address");
  }
  for (const title of ["St. Mary's school, Std. 5", "Teach Std.5 to children", "Clean up Dr. B.R. Ambedkar park", "Beach at 7 a.m. in Goa", "Walk with Dr. Rao at 3.30pm", "तट की सफाई करें"]) {
    expect(parseEvent(form({ title })).title).toBe(title);
  }
  // The space that is missing is added, so what is saved is no address.
  for (const [typed, saved] of [["Clean the lake at T.Nagar", "Clean the lake at T. Nagar"], ["Blood camp by K.S.Hegde Hospital", "Blood camp by K.S. Hegde Hospital"], ["Go to dr.com today friends", "Go to dr. com today friends"]]) {
    expect(parseEvent(form({ title: typed! })).title).toBe(saved);
  }
  for (const [typed, saved] of [["K.Ramesh", "K. Ramesh"], ["Dr.K.Rao", "Dr. K. Rao"], ["Md.Irfan", "Md. Irfan"], ["Ravi & Meera (NSS)", "Ravi & Meera (NSS)"], ["सुनीता पवार", "सुनीता पवार"], ["D‘Souza", "D‘Souza"]]) {
    expect(parseEvent(form({ coordinator_name: typed! })).coordinator_name).toBe(saved);
  }
  expect(() => parseEvent(form({ title: "See 192.168.10.5 for this" }))).toThrow("Title cannot have a web address");
  // An event from before these rules can still get another phone number.
  const before = { title: "Clean at evil.top now", coordinator_name: "Ravi 2", starts_at: fromIndia(inHours(72), "Start"), ends_at: fromIndia(inHours(96), "End"), closes_at: fromIndia(inHours(60), "Last") };
  const old = { title: before.title, coordinator_name: "Ravi 2", ends_at: inHours(96), closes_at: inHours(60) };
  expect(parseEvent(form({ ...old, coordinator_phone: "+91 22 2345 6789" }), new Date(), before)).toMatchObject({ title: before.title, coordinator_phone: "+912223456789" });
  expect(() => parseEvent(form({ ...old, ends_at: inHours(97) }), new Date(), before)).toThrow("20 hours");
});

test("filters from the address bar are cleaned", () => {
  expect(parseFilters({ cause: "Politics", city: ["a", "b"], mode: "toString", from: "2027-13-40", page: "-1" })).toEqual({ page: 1 });
  expect(parseFilters({ cause: "Health", city: " Pune ", mode: "online", from: "2027-01-10", page: "3" })).toEqual({
    cause: "Health", city: "Pune", mode: "online", from: "2027-01-10", page: 3,
  });
});

test("a place is found by its old and its new name", () => {
  expect(placeNames("Panjim")).toEqual(["panaji", "panjim"]);
  expect(placeNames("Bengaluru, Karnataka")).toContain("bangalore");
  expect(placeNames("New Delhi")).toContain("delhi");
  expect(placeNames("Margao 7")).toEqual(["Margao 7"]);
});

test("the calendar file follows the format, whatever the title is", () => {
  const event = {
    id: "x", title: "समुद्र तट की सफाई करें; bring gloves, water\nEND:VEVENT and a hat", starts_at: new Date("2027-01-10T01:00:00Z"), ends_at: new Date("2027-01-10T04:00:00Z"),
    venue: "Miramar circle, near the school", city: "Panaji", ngo_name: "Beach Trust", version: 3,
  };
  const file = calendarFile(event, "https://volunteerhub.example/events/x");
  const lines = file.split("\r\n");
  expect(lines.every((line) => Buffer.byteLength(line) <= 75 && !line.includes("\n"))).toBe(true);
  expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(1);
  const whole = file.replaceAll("\r\n ", "");
  expect(whole).toContain("DTSTART:20270110T010000Z");
  expect(whole).toContain("SUMMARY:समुद्र तट की सफाई करें\\; bring gloves\\, water\\nEND:VEVENT and a hat");
  expect(whole).toContain("LOCATION:Miramar circle\\, near the school\\, Panaji");
});

test("the questions of an NGO are short, and never ask for what nobody may ask", () => {
  expect(parseEvent(form({ "question-0": "Which T-shirt size do you wear?", "question-2": "Can you swim?" })).questions).toEqual(["Which T-shirt size do you wear?", "Can you swim?"]);
  expect(parseEvent(form({})).questions).toEqual([]);
  for (const fine of ["Can you bring a pan for cooking?", "Do you have a scooter?", "Do you have a driving licence for a van?", "Can you help at the voter awareness stall?", "Can you bring a passport size photo?", "Can you teach how to choose a safe password?", "Do you know how income tax works?"]) expect(parseEvent(form({ "question-0": fine })).questions).toEqual([fine]);
  for (const question of ["What is your Aadhaar number?", "Which caste are you?", "What is your Aadhar number?", "Your adhar card no", "Your PAN no please", "What is your voter ID?", "AadharCard no", "Your Aadhaar_number", "UID number please", "Your A/c number and IFSC", "P.A.N. number", "Your monthly income?", "Tell us your email password", "Your UPI ID please", "Fill this in: form.evil.top", "Age?"]) {
    expect(() => parseEvent(form({ "question-0": question })), question).toThrow();
  }
});
