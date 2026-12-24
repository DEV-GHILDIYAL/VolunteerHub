import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { InputError } from "../lib/ngo";
import { parseContacts, parseLikes, whyItFits } from "../lib/volunteer";

const app = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngo, otherNgo, admin] = [randomUUID(), randomUUID(), randomUUID()];
const crowd = Array.from({ length: 50 }, () => randomUUID());
const [asha, kabir, meera] = crowd as [string, string, string];
const people = [ngo, otherNgo, admin, ...crowd];

/** Runs as this person on a connection of its own, like lib/db.ts does. */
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

const join = async (user: string, id: string, needs: string | null = null) =>
  (await as<{ status: string }>(user, "select public.join_event($1, $2) as status", [id, needs]))[0]!.status;
const leave = (user: string, id: string) => as(user, "select public.leave_event($1)", [id]);
const list = (user: string, id: string) => as<Record<string, string | null>>(user, "select * from public.event_volunteers($1)", [id]);
const mine = async (user: string, id: string) => (await as<Record<string, unknown>>(user, "select * from public.my_events($1)", [id]))[0];
const decide = (by: string, application: string, decision: string) => as(by, "select public.decide_application($1, $2)", [application, decision]);
/** Saves the event as it is, with these changes. */
const saveAs = async (by: string, id: string, changes: object) => {
  const { rows } = await owner.query("select to_jsonb(e) || to_jsonb(p) as now from public.events e join public.event_private p on p.event_id = e.id where e.id = $1", [id]);
  return as(by, "select * from public.save_event($1, $2)", [id, JSON.stringify({ ...rows[0].now, ...changes })]);
};
const event = async (id: string) => (await owner.query("select * from public.events where id = $1", [id])).rows[0];
const change = (id: string, set: string) => owner.query(`update public.events set ${set} where id = $1`, [id]);
const mail = async (id: string, user?: string) =>
  (await owner.query("select kind from auth.mail where event_id = $1 and ($2::text is null or user_id = $2) order by id", [id, user ?? null])).rows.map((row) => row.kind);

async function newEvent({ capacity = 2, join_type = "instant", hours = 72, by = ngo, minimum_age = 18 } = {}): Promise<string> {
  const { rows } = await owner.query(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state, pin,
       capacity, join_type, minimum_age, risks, first_aid, women_facilities, languages, status, approved_at, published_at)
     select n.id, 'Clean Miramar beach', 'Environment', repeat('a', 50), repeat('a', 50), now() + $2 * interval '1 hour',
       now() + ($2 + 3) * interval '1 hour', now() + ($2 - 2) * interval '1 hour', 'in_person', 'Miramar circle', 'Panaji', 'Goa', '403001',
       $3, $4, $5, 'Sun', 'Kit', 'Toilet', '{}', 'published', now(), now()
     from public.ngos n where n.owner_id = $1 returning id`,
    [by, hours, capacity, join_type, minimum_age],
  );
  await owner.query("insert into public.event_private values ($1, 'Ravi', '+919876543210', null)", [rows[0].id]);
  return rows[0].id;
}

beforeAll(async () => {
  await Promise.all([auth.connect(), owner.connect()]);
  await owner.query(
    `insert into auth."user" (id, name, email, "dateOfBirth") select id, 'Person', id || '@example.test', '1990-01-01' from unnest($1::text[]) as id`,
    [people],
  );
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
  await owner.query("insert into public.volunteer_private select id, '9876500000', 'Mother', '9876500001' from unnest($1::text[]) as id", [crowd]);
});
beforeEach(async () => {
  await owner.query("delete from public.ngos where owner_id = any($1)", [people]);
  await owner.query("delete from auth.mail where user_id = any($1)", [people]);
  await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description,
       contact_phone, status, submitted_at, verified_until)
     select id, 'Test NGO', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Address', '{Health}', 'Runs clinics',
       '9876543210', 'verified', now(), public.today() + 90 from unnest($1::text[]) as id`,
    [[ngo, otherNgo]],
  );
});
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [people]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [people]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

test("when 50 people want the last place at once, one gets it and the rest wait", async () => {
  const id = await newEvent({ capacity: 1 });
  const results = await Promise.all(crowd.map((person) => join(person, id)));
  expect(results.filter((status) => status === "confirmed")).toHaveLength(1);
  expect(results.filter((status) => status === "waitlisted")).toHaveLength(49);
  expect((await event(id)).confirmed_count).toBe(1);
});

test("joining twice, even at once, keeps one row and one place", async () => {
  const id = await newEvent();
  expect(await Promise.all([join(asha, id), join(asha, id), join(asha, id)])).toEqual(["confirmed", "confirmed", "confirmed"]);
  expect((await event(id)).confirmed_count).toBe(1);
  expect(await mail(id)).toEqual(["confirmed"]);
});

test("a free place goes to the front of the line, and joining again starts at the back", async () => {
  const id = await newEvent({ capacity: 1 });
  await join(asha, id);
  await join(kabir, id);
  await join(meera, id);
  expect((await mine(meera, id))!.line).toBe(2);
  await leave(asha, id);
  expect((await mine(kabir, id))!.status).toBe("confirmed");
  expect(await mail(id, kabir)).toContain("promoted");
  expect(await mail(id, asha)).toEqual(["left"]);
  expect(await join(asha, id)).toBe("waitlisted");
  expect((await mine(asha, id))!.line).toBe(2);
  await leave(kabir, id);
  expect((await mine(meera, id))!.status).toBe("confirmed");
});

test("after the last time to join, leaving works but nobody is moved up by surprise", async () => {
  const id = await newEvent({ capacity: 1 });
  await join(asha, id);
  await join(kabir, id);
  await change(id, "closes_at = now()");
  await expect(join(meera, id)).rejects.toThrow("JOIN_CLOSED");
  await leave(asha, id);
  expect((await mine(kabir, id))!.status).toBe("waitlisted");
  await change(id, "starts_at = now(), closes_at = now(), ends_at = now() + interval '1 hour'");
  await expect(leave(kabir, id)).rejects.toThrow("LEAVE_CLOSED");
});

test("more places move the line up, and there can never be fewer places than confirmed people", async () => {
  const id = await newEvent({ capacity: 1 });
  await join(asha, id);
  await join(kabir, id);
  await change(id, "capacity = 2");
  expect((await mine(kabir, id))!.status).toBe("confirmed");
  await expect(change(id, "capacity = 1")).rejects.toThrow("CAPACITY_TOO_LOW");
});

test("a person cannot hold places at two events at the same time", async () => {
  const [first, second, later] = [await newEvent(), await newEvent({ by: otherNgo, hours: 74 }), await newEvent({ hours: 75 })];
  const both = await Promise.allSettled([join(asha, first), join(asha, second)]);
  expect(both.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(String((both.find((result) => result.status === "rejected") as PromiseRejectedResult).reason)).toContain("BUSY");

  const [a, b] = [await newEvent({ capacity: 1, hours: 200 }), await newEvent({ hours: 200 })];
  await join(kabir, a);
  await join(meera, a);
  await join(asha, a);
  await join(meera, b);
  await leave(kabir, a);
  // Meera is first in line, but busy now.
  expect((await mine(meera, a))!.status).toBe("waitlisted");
  expect((await mine(asha, a))!.status).toBe("confirmed");
  expect(later).toBeTruthy();
});

test("who cannot join: visitors, the NGO itself, people too young, and people without an emergency contact", async () => {
  const id = await newEvent({ minimum_age: 60 });
  await expect(join("", id)).rejects.toThrow("NOT_ALLOWED");
  await expect(join(ngo, id)).rejects.toThrow("OWN_EVENT");
  await expect(join(asha, id)).rejects.toThrow("TOO_YOUNG");
  await expect(join(otherNgo, await newEvent())).rejects.toThrow("CONTACT_REQUIRED");
  for (const status of ["draft", "submitted", "suspended", "cancelled"]) {
    const closed = await newEvent();
    await change(closed, `status = '${status}'`);
    await expect(join(asha, closed)).rejects.toThrow("JOIN_CLOSED");
  }
  const hidden = await newEvent();
  await owner.query("update public.ngos set status = 'suspended' where owner_id = $1", [ngo]);
  await expect(join(asha, hidden)).rejects.toThrow("JOIN_CLOSED");
});

test("the NGO accepts people one by one, up to the number of places", async () => {
  const id = await newEvent({ capacity: 1, join_type: "approval" });
  expect(await join(asha, id, "I use a wheelchair")).toBe("pending");
  await join(kabir, id);
  await join(meera, id);
  expect(await mail(id, ngo)).toEqual(["applied"]);
  const [first, second, third] = (await list(ngo, id)).map((row) => row.id!) as [string, string, string];
  for (const stranger of ["", asha, otherNgo, admin]) await expect(decide(stranger, first, "confirmed")).rejects.toThrow("NOT_ALLOWED");
  await expect(decide(ngo, first, "withdrawn")).rejects.toThrow("CHANGED");
  await decide(ngo, first, "confirmed");
  await expect(decide(ngo, second, "confirmed")).rejects.toThrow("EVENT_FULL");
  await expect(decide(ngo, first, "rejected")).rejects.toThrow("CHANGED");
  await decide(ngo, second, "waitlisted");
  await decide(ngo, third, "rejected");
  await expect(join(meera, id)).rejects.toThrow("NOT_ACCEPTED");
  await leave(asha, id);
  // The NGO chooses who is next.
  expect((await mine(kabir, id))!.status).toBe("waitlisted");
  await decide(ngo, second, "confirmed");
  expect((await mine(kabir, id))!.status).toBe("confirmed");
});

test("an NGO sees phone numbers only of confirmed volunteers, and only until a week after the event", async () => {
  const id = await newEvent({ join_type: "approval" });
  await join(asha, id, "I use a wheelchair");
  const [row] = await list(ngo, id);
  expect(row).toMatchObject({ name: "Person", needs: "I use a wheelchair", phone: null, emergency_phone: null });
  expect(JSON.stringify(row)).not.toContain("@");
  await decide(ngo, row!.id!, "confirmed");
  expect((await list(ngo, id))[0]).toMatchObject({ phone: "9876500000", emergency_name: "Mother", emergency_phone: "9876500001" });
  for (const stranger of ["", asha, kabir, otherNgo, admin]) expect(await list(stranger, id)).toEqual([]);

  await change(id, "starts_at = now() - interval '9 days', ends_at = now() - interval '8 days 20 hours', closes_at = now() - interval '9 days'");
  expect((await list(ngo, id))[0]).toMatchObject({ name: "Person", needs: null, phone: null, emergency_name: null });
  await change(id, "starts_at = now() + interval '1 day', ends_at = now() + interval '26 hours'");
  await owner.query("update public.ngos set status = 'suspended' where owner_id = $1", [ngo]);
  expect(await list(ngo, id)).toEqual([]);
});

test("a volunteer sees the coordinator only with a confirmed place at an event that is on", async () => {
  const id = await newEvent({ capacity: 1 });
  await join(asha, id);
  await join(kabir, id);
  expect(await mine(asha, id)).toMatchObject({ state: "on", coordinator_phone: "+919876543210", venue: "Miramar circle" });
  expect(await mine(kabir, id)).toMatchObject({ coordinator_name: null, coordinator_phone: null });
  expect(await mine(meera, id)).toBeUndefined();
  await change(id, "status = 'suspended'");
  expect(await mine(asha, id)).toMatchObject({ state: "hidden", coordinator_phone: null, venue: null, city: null });
});

test("nobody can read another person's details or skip the functions", async () => {
  const id = await newEvent();
  await join(asha, id);
  await as(asha, "insert into public.volunteers (user_id, city, state) values ($1, 'Panaji', 'Goa')", [asha]);
  for (const table of ["volunteers", "volunteer_private", "applications"]) {
    expect(await as(asha, `select user_id from public.${table}`)).toEqual([{ user_id: asha }]);
    for (const stranger of ["", ngo, admin]) expect(await as(stranger, `select user_id from public.${table}`)).toEqual([]);
  }
  await expect(as(kabir, "insert into public.volunteers (user_id, city, state) values ($1, 'x', 'y')", [asha])).rejects.toThrow(/row-level security/);
  expect(await as(kabir, "update public.volunteer_private set phone = '00000000' where user_id = $1 returning 1", [asha])).toEqual([]);
  await expect(as(asha, "update public.applications set status = 'confirmed'")).rejects.toThrow(/permission denied/);
  await expect(as(asha, "insert into public.applications (event_id, user_id, status) values ($1, $2, 'confirmed')", [id, asha])).rejects.toThrow(/permission denied/);
  await expect(as(asha, "select * from auth.mail")).rejects.toThrow(/permission denied/);
  await expect(as(asha, "select auth.take_mail()")).rejects.toThrow(/permission denied/);
  await expect(auth.query("select * from public.applications")).rejects.toThrow(/permission denied/);
});

test("volunteers hear when an event moves, is hidden, returns or is cancelled", async () => {
  const id = await newEvent();
  await join(asha, id);
  await owner.query("delete from auth.mail where event_id = $1", [id]);
  await change(id, "bring = 'Water'");
  expect(await mail(id)).toEqual([]);
  await change(id, "venue = 'Caranzalem'");
  await change(id, "status = 'suspended'");
  await change(id, "status = 'published'");
  expect(await mail(id)).toEqual(["changed", "hidden", "shown"]);
  await as(ngo, "select public.cancel_event($1, 'Rain')", [id]);
  expect(await mail(id)).toEqual(["cancelled"]);
  expect(await mine(asha, id)).toMatchObject({ status: "event_cancelled", state: "cancelled" });
  expect((await event(id)).confirmed_count).toBe(0);
});

test("when a new NGO moves an event, volunteers hear it after an admin approves it", async () => {
  const id = await newEvent({ capacity: 1 });
  await join(asha, id);
  await join(kabir, id);
  await owner.query("delete from auth.mail where event_id = $1", [id]);
  await saveAs(ngo, id, { venue: "Somewhere else" });
  await saveAs(ngo, id, { venue: "Somewhere else again" });
  // The place that was checked still counts, and the page warns.
  expect(await mail(id)).toEqual(["moving"]);
  expect(await mine(asha, id)).toMatchObject({ state: "on", venue: "Miramar circle", change_waiting: true });
  expect(await mine(kabir, id)).toMatchObject({ status: "waitlisted", change_waiting: false });
  await saveAs(ngo, id, { bring: "Water" });
  expect(await mine(asha, id)).toMatchObject({ change_waiting: false });
  expect(await mail(id)).toEqual([]);
  await saveAs(ngo, id, { venue: "Caranzalem" });
  await expect(saveAs(ngo, id, { mode: "online", venue: null, city: null, state: null, pin: null, meeting_url: "https://meet.example.org" })).rejects.toThrow("MODE_LOCKED");
  const { rows } = await owner.query("select proposed_at::text as at from public.event_private where event_id = $1", [id]);
  await as(admin, "select public.review_event($1, $2, 'approved', null)", [id, rows[0].at]);
  expect(await mail(id)).toEqual(["changed", "changed"]);
  expect(await mine(asha, id)).toMatchObject({ venue: "Caranzalem", change_waiting: false });
});

test("who read that an event may move also hears that it does not", async () => {
  const id = await newEvent();
  await join(asha, id);
  await join(kabir, id);
  await owner.query("delete from auth.mail where event_id = $1", [id]);
  await saveAs(ngo, id, { venue: "Somewhere else" });
  // The email to Asha has gone out, the one to Kabir has not.
  await owner.query("delete from auth.mail where event_id = $1 and user_id = $2", [id, asha]);
  const { rows } = await owner.query("update public.event_private set proposed_at = now() - interval '11 minutes' where event_id = $1 returning proposed_at::text as at", [id]);
  expect(rows).toHaveLength(1);
  await owner.query("alter table public.event_private disable trigger before_move_change");
  await owner.query("update public.event_private set move_since = now() - interval '20 minutes' where event_id = $1", [id]);
  await owner.query("alter table public.event_private enable trigger before_move_change");
  // Saved again just before the admin decides.
  await saveAs(ngo, id, { venue: "Somewhere else again" });
  const again = await owner.query("select proposed_at::text as at from public.event_private where event_id = $1", [id]);
  await as(admin, "select public.review_event($1, $2, 'returned', 'Which building?')", [id, again.rows[0].at]);
  expect(await mail(id, asha)).toEqual(["kept"]);
  expect(await mail(id, kabir)).toEqual([]);
});

test("an approved link or a hidden event sends no email that says otherwise", async () => {
  const id = await newEvent();
  await join(asha, id);
  await saveAs(ngo, id, { venue: "Somewhere else", coordinator_phone: "9000000001" });
  await owner.query("delete from auth.mail where event_id = $1 and kind <> 'contact'", [id]);
  await owner.query("alter table public.event_private disable trigger before_move_change");
  const { rows } = await owner.query("update public.event_private set move_since = now() - interval '20 minutes' where event_id = $1 returning proposed_at::text as at", [id]);
  await owner.query("alter table public.event_private enable trigger before_move_change");
  await as(admin, "select public.review_event($1, $2, 'approved', null)", [id, rows[0].at]);
  expect((await mail(id)).sort()).toEqual(["changed", "contact"]);
  await as(admin, "select public.review_event($1, null, 'suspended', 'We look at something')", [id]);
  expect(await mail(id)).toEqual(["hidden"]);
  await leave(asha, id);
  expect(await mail(id)).toEqual([]);
});

test("confirmed volunteers hear once about a new link or phone number", async () => {
  const id = await newEvent({ capacity: 1 });
  await change(id, "mode = 'online', venue = null, city = null, state = null, pin = null");
  await join(asha, id);
  await join(kabir, id);
  await owner.query("delete from auth.mail where event_id = $1", [id]);
  const set = (what: string) => owner.query(`update public.event_private set ${what} where event_id = $1`, [id]);
  await set("coordinator_name = 'Meera'");
  expect(await mail(id)).toEqual([]);
  for (let i = 0; i < 10; i++) await set(`coordinator_phone = '900000000${i}'`);
  await set("meeting_url = 'https://meet.example.org/new'");
  expect(await mail(id, asha)).toEqual(["contact"]);
  expect(await mail(id, kabir)).toEqual([]);
});

test("whoever has no place when the event starts hears it once", async () => {
  const id = await newEvent({ capacity: 1, join_type: "approval" });
  await join(asha, id);
  await join(kabir, id);
  const [, second] = await list(ngo, id);
  await decide(ngo, second!.id!, "waitlisted");
  const start = (hours: number) => change(id, `starts_at = now() - interval '${hours} hours', closes_at = now() - interval '${hours} hours', ends_at = now() - interval '${hours - 3} hours'`);
  const remind = async () => {
    await owner.query("delete from auth.mail where event_id = $1", [id]);
    await auth.query("select auth.queue_reminders()");
    return mail(id);
  };
  await start(1);
  expect(await remind()).toEqual(["no_answer", "no_answer"]);
  expect([(await mine(asha, id))!.status, (await mine(kabir, id))!.status]).toEqual(["rejected", "rejected"]);
  expect(await remind()).toEqual([]);
  // Old rows from before this rule cause no emails.
  await owner.query("update public.applications set status = 'pending' where event_id = $1", [id]);
  await start(72);
  expect(await remind()).toEqual([]);
  expect((await mine(asha, id))!.status).toBe("rejected");
});

test("when nobody has to be accepted any more, those who asked first get the places", async () => {
  const id = await newEvent({ join_type: "approval" });
  await join(asha, id);
  await join(kabir, id);
  await join(crowd[3]!, id);
  await change(id, "join_type = 'instant'");
  expect(await join(meera, id)).toBe("waitlisted");
  expect([(await mine(asha, id))!.status, (await mine(kabir, id))!.status]).toEqual(["confirmed", "confirmed"]);
  expect(await mine(crowd[3]!, id)).toMatchObject({ status: "waitlisted", line: 1 });
  expect(await mail(id, asha)).toContain("promoted");
  expect(await mail(id, crowd[3])).toEqual(["pending", "waitlisted"]);
});

test("an email in the queue knows its event", async () => {
  const id = await newEvent();
  await join(asha, id);
  const { rows } = await auth.query("select * from auth.take_mail()");
  expect(rows.find((row) => row.event_id === id)).toMatchObject({ kind: "confirmed", title: "Clean Miramar beach", ngo: "Test NGO" });
});

test("volunteers hear when an NGO is suspended or a returned event is deleted", async () => {
  const id = await newEvent();
  await join(asha, id);
  await owner.query("update public.ngos set status = 'suspended' where owner_id = $1", [ngo]);
  expect(await mail(id, asha)).toContain("hidden");
  await owner.query("update public.ngos set status = 'verified' where owner_id = $1", [ngo]);
  await change(id, "status = 'draft'");
  expect(await as(ngo, "delete from public.events where id = $1 returning id", [id])).toHaveLength(1);
  expect(await mail(id)).toEqual(["cancelled"]);
});

test("an online event cannot become one in person and show the NGO everyone's phone number", async () => {
  const id = await newEvent();
  await change(id, "mode = 'online', venue = null, city = null, state = null, pin = null");
  await join(asha, id);
  expect((await list(ngo, id))[0]).toMatchObject({ status: "confirmed", phone: null, emergency_phone: null });
  const inPerson = "mode = 'in_person', venue = 'x', city = 'x', state = 'x', pin = '403001'";
  await expect(change(id, inPerson)).rejects.toThrow("MODE_LOCKED");
  await leave(asha, id);
  await change(id, inPerson);
});

test("a newcomer cannot jump the line when an account was deleted", async () => {
  const gone = randomUUID();
  await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Gone', $1 || '@example.test', '1990-01-01')`, [gone]);
  await owner.query("insert into public.volunteer_private values ($1, '9876500000', 'Mother', '9876500001')", [gone]);
  const id = await newEvent({ capacity: 1 });
  await join(gone, id);
  await join(kabir, id);
  await owner.query(`delete from auth."user" where id = $1`, [gone]);
  expect(await join(meera, id)).toBe("waitlisted");
  expect((await mine(kabir, id))!.status).toBe("confirmed");
});

test("saving an event many times sends one email, ten minutes later", async () => {
  const id = await newEvent();
  await join(asha, id);
  for (const venue of ["A", "B", "C"]) await change(id, `venue = '${venue}'`);
  const { rows } = await owner.query("select next_try_at > now() + interval '9 minutes' as later from auth.mail where event_id = $1 and kind = 'changed'", [id]);
  expect(rows).toEqual([{ later: true }]);
});

test("what someone wrote about their needs is deleted a week after the event", async () => {
  const id = await newEvent();
  await join(asha, id, "I use a wheelchair");
  const needs = async () => (await owner.query("select needs from public.applications where event_id = $1", [id])).rows[0].needs;
  await auth.query("select auth.queue_reminders()");
  expect(await needs()).toBe("I use a wheelchair");
  await change(id, "starts_at = now() - interval '9 days', ends_at = now() - interval '8 days 20 hours', closes_at = now() - interval '9 days'");
  await auth.query("select auth.queue_reminders()");
  expect(await needs()).toBe(null);
});

test("deleting an account frees its place", async () => {
  const gone = randomUUID();
  await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Gone', $1 || '@example.test', '1990-01-01')`, [gone]);
  await owner.query("insert into public.volunteer_private values ($1, '9876500000', 'Mother', '9876500001')", [gone]);
  const id = await newEvent();
  await join(gone, id);
  await auth.query(`delete from auth."user" where id = $1`, [gone]);
  expect((await event(id)).confirmed_count).toBe(0);
});

test("each reminder is sent once, two days and three hours before", async () => {
  const id = await newEvent({ hours: 47 });
  await join(asha, id);
  await join(kabir, id);
  await leave(kabir, id);
  await owner.query("delete from auth.mail where event_id = $1", [id]);
  const remind = async () => {
    await auth.query("select auth.queue_reminders()");
    const sent = await mail(id);
    await owner.query("delete from auth.mail where event_id = $1", [id]);
    return sent;
  };
  expect(await remind()).toEqual([]);
  await owner.query("update public.applications set confirmed_at = now() - interval '3 days' where event_id = $1 and status = 'confirmed'", [id]);
  expect(await remind()).toEqual(["reminder"]);
  expect(await remind()).toEqual([]);
  await owner.query("update public.applications set reminded = 1 where event_id = $1", [id]);
  await owner.query("alter table public.events disable trigger before_event_change");
  await change(id, "closes_at = now(), starts_at = now() + interval '2 hours', ends_at = now() + interval '4 hours'");
  await owner.query("alter table public.events enable trigger before_event_change");
  expect(await remind()).toEqual(["reminder"]);
  expect(await remind()).toEqual([]);
});

test("two senders never take the same email", async () => {
  const id = await newEvent({ capacity: 50 });
  await Promise.all(crowd.slice(0, 15).map((person) => join(person, id)));
  // The site sends too, and other tests have emails waiting. So this looks at all that is taken, and gives it back.
  const senders = [new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL }), new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL })];
  const taken: string[][] = [];
  for (const sender of senders) {
    await sender.connect();
    await sender.query("begin");
    taken.push((await sender.query<{ id: string }>("select id from auth.take_mail()")).rows.map((row) => row.id));
  }
  for (const sender of senders) await sender.end();
  expect(taken[0]!.length).toBeGreaterThan(0);
  expect(taken[1]!.filter((one) => taken[0]!.includes(one))).toEqual([]);
});

function form(values: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) for (const one of [value].flat()) data.append(name, one);
  return data;
}

test("the forms refuse what makes no sense", () => {
  const likes = { city: "Pune", state: "Maharashtra", days: "any", mode: "any" };
  expect(parseLikes(form({ ...likes, causes: ["Health", "Health"] }))).toMatchObject({ city: "Pune", causes: ["Health"], languages: [] });
  for (const change of <Record<string, string | string[]>[]>[{ city: "" }, { state: "Texas" }, { days: "monday" }, { mode: "constructor" }, { causes: "Politics" }, {
    causes: ["Animals", "Children", "Disability", "Education", "Environment", "Health"],
  }]) expect(() => parseLikes(form({ ...likes, ...change })), JSON.stringify(change)).toThrow(InputError);

  const contact = { phone: "+91 98765 00000", emergency_name: "Mother", emergency_phone: "98765 00001" };
  expect(parseContacts(form(contact))).toEqual({ phone: "+919876500000", emergency_name: "Mother", emergency_phone: "9876500001" });
  const phone = (value: string) => parseContacts(form({ ...contact, phone: value })).phone;
  expect(["9876500000", "0832 222 3333", "91 98765 00000", "+44 20 7946 0000", "+91 (0) 98765 00000", "98765–00000"].map(phone)).toEqual(["9876500000", "08322223333", "+919876500000", "+442079460000", "+919876500000", "9876500000"]);
  for (const change of [{ phone: "" }, { emergency_name: "" }, { emergency_phone: "call" }, { emergency_phone: "9876500000" }, { emergency_phone: "98765 0000" }, { phone: "12345678" }, { phone: "+91 98765 0000" }]) {
    expect(() => parseContacts(form({ ...contact, ...change })), JSON.stringify(change)).toThrow(InputError);
  }
});

test("picks are scored by cause, place, day and language", () => {
  // A Saturday.
  const at = { cause: "Health", city: "Pune", state: "Maharashtra", mode: "in_person" as const, languages: ["Hindi"], skills: ["Teaching"], starts_at: new Date("2027-01-09T04:00:00Z") };
  const likes = { city: "pune ", state: "Maharashtra", causes: ["Health"], languages: ["Hindi"], skills: [] as string[], days: "weekend" as const, mode: "any" as const };
  const now = new Date("2027-01-01T00:00:00Z");
  expect(whyItFits(at, likes, now)).toEqual({ points: 85, why: "Matches Health, in Pune" });
  expect(whyItFits(at, { ...likes, skills: ["Teaching"] }, now)).toEqual({ points: 100, why: "Matches Health, uses your skill: Teaching, in Pune" });
  expect(whyItFits({ ...at, city: "Mumbai" }, likes, now).points).toBe(70);
  expect(whyItFits(at, { ...likes, days: "weekday" }, now).points).toBe(70);
  expect(whyItFits({ ...at, mode: "online", city: null, state: null }, likes, now)).toEqual({ points: 85, why: "Matches Health, online" });
  expect(whyItFits(at, { ...likes, mode: "online" }, now).points).toBe(0);
});
