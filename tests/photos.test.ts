import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngo, other, admin, asha, kabir] = Array.from({ length: 5 }, () => randomUUID());
const people = [ngo, other, admin, asha, kabir] as string[];
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("a photo")]);
let event = "";

async function as<T extends pg.QueryResultRow>(user: string, sql: string, values: unknown[] = []) {
  await app.query("begin");
  try {
    await app.query("select set_config('app.user_id', $1, true)", [user]);
    const result = await app.query<T>(sql, values);
    await app.query("commit");
    return result.rows;
  } catch (error) {
    await app.query("rollback");
    throw error;
  }
}
const add = (user = ngo, id = event) => as(user!, "select public.save_photo($1, $2, $2)", [id, jpeg]);
const seen = async (user: string) => (await as<{ id: string; state: string }>(user, "select id, state from public.photos where event_id = $1 order by created_at", [event]));
const ask = (id: string, on = true, user = ngo) => as<{ ids: string[] | null }>(user!, "select public.ask_public($1, $2) as ids", [id, on]);
const review = (id: string, decision: string, reason: string | null = "A child is in it", by = admin) => as<{ owner: string }>(by!, "select public.review_photo($1, $2, $3) as owner", [id, decision, reason]);
const guest = async (photo: string | null, kind = "photo", at: string | null = null) =>
  (await auth.query("select auth.file_guest_report($1, $2, null, $3, 'My daughter is in it', 'mother@example.test') as reference", [kind, at, photo])).rows[0].reference as string;

async function newEvent(by: string, hours: number, status = "published") {
  const { rows } = await owner.query(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, 'Clean the beach', 'Health', repeat('a', 50), repeat('a', 50), s, s + interval '2 hours', s - interval '1 hour', 'online', 5, 'instant', 18, '{}', $3, now(), now()
     from public.ngos n, (select now() + $2 * interval '1 hour' as s) t where n.owner_id = $1 returning id`,
    [by, hours, status],
  );
  await owner.query("insert into public.event_private values ($1, 'Ravi', '9876543210', 'https://meet.example.org')", [rows[0].id]);
  return rows[0].id as string;
}

beforeAll(async () => {
  await Promise.all([app.connect(), auth.connect(), owner.connect()]);
  for (const id of people) await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Asha Rao', $2, '1990-01-01')`, [id, `${id}@example.test`]);
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
beforeEach(async () => {
  await owner.query("delete from public.reports where reporter_id = any($1) or guest_email = 'mother@example.test'", [people]);
  await owner.query("delete from public.ngos where owner_id = any($1)", [people]);
  await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description, contact_phone, status, submitted_at, verified_until)
     select id, 'Test NGO', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Secret address', '{Health}', 'Runs clinics', '9876543210', 'verified', now(), public.today() + 90
     from unnest($1::text[]) as id`,
    [[ngo, other, admin]],
  );
  event = await newEvent(ngo!, -3);
  await owner.query("insert into public.applications (event_id, user_id, status, confirmed_at) values ($1, $2, 'attended', now()), ($1, $3, 'confirmed', now())", [event, asha, kabir]);
});
afterAll(async () => {
  await owner.query("delete from public.reports where reporter_id = any($1) or guest_email = 'mother@example.test'", [people]);
  await owner.query(`delete from auth."user" where id = any($1)`, [people]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [people]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

test("only the NGO, admins and those who came see a private photo", async () => {
  await add();
  for (const user of [ngo, admin, asha]) expect(await seen(user!)).toHaveLength(1);
  // Kabir had a place, but nobody recorded that he came.
  for (const user of ["", other, kabir]) expect(await seen(user!)).toEqual([]);
  await expect(as(asha!, "update public.photos set state = 'public'")).rejects.toThrow(/permission denied/);
  await owner.query("update public.events set status = 'suspended' where id = $1", [event]);
  expect(await seen(asha!)).toEqual([]);
});

test("an NGO adds photos only to its own event, once it has started", async () => {
  await expect(add(other)).rejects.toThrow("PHOTOS_CLOSED");
  await expect(add(ngo, await newEvent(ngo!, 5))).rejects.toThrow("PHOTOS_CLOSED");
  await expect(add(ngo, await newEvent(ngo!, -24 * 61 - 3))).rejects.toThrow("PHOTOS_CLOSED");
  await expect(as(ngo!, "select public.save_photo($1, $2, $2)", [event, Buffer.from("<svg/>")])).rejects.toThrow(/check constraint/);
  await owner.query("insert into public.photos (event_id, data, small) select $1, $2, $2 from generate_series(1, 50)", [event, jpeg]);
  await expect(add()).rejects.toThrow("TOO_MANY_PHOTOS");
});

test("those who came hear about the photos once", async () => {
  await add();
  await add();
  const { rows } = await owner.query("select user_id, next_try_at > now() + interval '50 minutes' as later from auth.mail where event_id = $1 and kind = 'photos'", [event]);
  expect(rows).toEqual([{ user_id: asha, later: true }]);
});

test("whoever is recorded later hears too, and nobody hears about photos that are gone", async () => {
  const mails = async () => (await owner.query("select user_id from auth.mail where event_id = $1 and kind = 'photos'", [event])).rows.map(({ user_id }) => user_id);
  await owner.query("update public.applications set status = 'confirmed' where event_id = $1", [event]);
  await add();
  expect(await mails()).toEqual([]);
  await owner.query("update public.applications set status = 'attended' where event_id = $1 and user_id = $2", [event, kabir]);
  await add();
  await owner.query("update public.applications set status = 'attended' where event_id = $1", [event]);
  expect((await mails()).sort()).toEqual([asha, kabir].sort());
  for (const { id } of await seen(ngo!)) await as(ngo!, "select public.remove_photo($1)", [id]);
  expect(await mails()).toEqual([]);
  await add();
  expect(await mails()).toHaveLength(2);
});

test("an account cannot be deleted while someone wants an admin to see one of its photos", async () => {
  await add();
  const [photo] = await seen(ngo!);
  await as(asha!, "select public.file_report('child_safety', null, null, null, 'Look at this photo', $1)", [photo!.id]);
  // Long over, so the attendance list does not hold the account back.
  await owner.query("update public.events set starts_at = starts_at - interval '20 days', ends_at = ends_at - interval '20 days', closes_at = closes_at - interval '20 days' where id = $1", [event]);
  await expect(auth.query("select auth.delete_account($1)", [ngo])).rejects.toThrow("PHOTO_HIDDEN");
});

test("a photo is public only after an admin said so, and five at most", async () => {
  for (let i = 0; i < 6; i++) await add();
  const [first, second, ...rest] = await seen(ngo!);
  await expect(ask(first!.id, true, other)).rejects.toThrow("CHANGED");
  expect((await ask(first!.id))[0]!.ids).toContain(admin);
  expect(await seen("")).toEqual([]);
  await expect(review(first!.id, "public", null, ngo)).rejects.toThrow("NOT_ALLOWED");
  await expect(review(second!.id, "public")).rejects.toThrow("CHANGED");
  expect(await review(first!.id, "public")).toEqual([{ owner: ngo }]);
  expect(await seen("")).toMatchObject([{ id: first!.id, state: "public" }]);
  await ask(second!.id);
  await expect(review(second!.id, "private", " ")).rejects.toThrow("REASON_REQUIRED");
  await review(second!.id, "private");
  expect((await owner.query("select state, answer from public.photos where id = $1", [second!.id])).rows).toEqual([{ state: "private", answer: "A child is in it" }]);
  for (const { id } of rest) await ask(id);
  await expect(ask(second!.id)).rejects.toThrow("TOO_MANY_PUBLIC");
  await ask(first!.id, false);
  expect(await seen("")).toEqual([]);
});

test("a photo goes at once when someone without an account asks, and only an admin brings it back", async () => {
  await add();
  const [photo] = await seen(ngo!);
  // A stranger cannot hide what a stranger cannot see.
  await expect(guest(photo!.id)).rejects.toThrow("REPORT_TARGET_GONE");
  await ask(photo!.id);
  await review(photo!.id, "public");
  expect(await guest(photo!.id)).toMatch(/^R-/);
  for (const user of ["", asha]) expect(await seen(user!)).toEqual([]);
  await expect(as(ngo!, "select public.remove_photo($1)", [photo!.id])).rejects.toThrow("CHANGED");
  await expect(ask(photo!.id, false)).rejects.toThrow("CHANGED");
  const [report] = await as<{ about: string; reporter: string; kind: string }>(admin!, "select about, reporter, kind from public.all_reports(true) where event_id = $1", [event]);
  expect(report).toEqual({ about: "A photo of Clean the beach", reporter: "someone without an account (mother@example.test)", kind: "photo" });
  await review(photo!.id, "restore", null);
  expect(await seen("")).toMatchObject([{ state: "public" }]);
  // A stranger cannot hide it again after that, but the admin still reads the report. Someone who was there can.
  await guest(photo!.id);
  expect(await seen("")).toMatchObject([{ state: "public" }]);
  await as(other!, "select public.file_report('photo', null, null, null, 'I do not like this photo', $1)", [photo!.id]);
  expect(await seen("")).toMatchObject([{ state: "public" }]);
  await guest(photo!.id, "child_safety");
  expect(await seen("")).toEqual([]);
  await review(photo!.id, "restore");
  await as(asha!, "select public.file_report('photo', null, null, null, 'I am in this photo', $1)", [photo!.id]);
  expect(await seen("")).toEqual([]);
  await review(photo!.id, "delete");
  expect(await seen(ngo!)).toEqual([]);
});

test("whoever came can have a private photo hidden", async () => {
  await add();
  const [photo] = await seen(asha!);
  const report = (user: string) => as(user, "select public.file_report('photo', null, null, null, 'I am in this photo', $1)", [photo!.id]);
  await expect(report(kabir!)).rejects.toThrow("REPORT_TARGET_GONE");
  await report(asha!);
  expect(await seen(asha!)).toEqual([]);
  expect(await seen(admin!)).toMatchObject([{ state: "hidden" }]);
});

test("other reports cannot use up the way for parents", async () => {
  await owner.query("insert into public.reports (kind, about, details, guest, guest_email) select 'other', 'VolunteerHub', 'Something that is not true', true, 'mother@example.test' from generate_series(1, 400)");
  await expect(guest(null, "other")).rejects.toThrow("TOO_MANY_REPORTS");
  await add();
  const [photo] = await seen(ngo!);
  await ask(photo!.id);
  await review(photo!.id, "public");
  expect(await guest(photo!.id)).toMatch(/^R-/);
  // Twenty a day about one photo that is off the site already. If it comes back, the next one counts again.
  for (let i = 0; i < 19; i++) await guest(photo!.id);
  await expect(guest(photo!.id)).rejects.toThrow("TOO_MANY_REPORTS");
  await owner.query("update public.photos set state = 'public', hidden_from = null where id = $1", [photo!.id]);
  await guest(photo!.id);
  expect(await seen("")).toEqual([]);
});

test("the pages cannot file a report without an account", async () => {
  await expect(as("", "select public.file_report('other', null, null, null, 'Something bad happened')")).rejects.toThrow("NOT_ALLOWED");
  await expect(app.query("select auth.file_guest_report('other', null, null, null, 'Something bad happened', null)")).rejects.toThrow(/permission denied/);
  await expect(app.query("select guest_email from public.reports")).rejects.toThrow(/permission denied/);
  // About an event as well, but not about attendance.
  expect(await guest(null, "unsafe", event)).toMatch(/^R-/);
  await expect(guest(null, "attendance", event)).rejects.toThrow("ATTENDANCE_REPORT_CLOSED");
});

test("old private photos and the email of a closed guest report are deleted", async () => {
  await add();
  await add();
  const [first] = await seen(ngo!);
  await ask(first!.id);
  await review(first!.id, "public");
  await guest(null, "other");
  await owner.query("update public.events set starts_at = starts_at - interval '200 days', ends_at = ends_at - interval '200 days', closes_at = closes_at - interval '200 days' where id = $1", [event]);
  await owner.query("update public.reports set answer = 'Done', closed_at = now() - interval '91 days' where guest_email = 'mother@example.test'");
  await auth.query("select auth.clean_up()");
  expect(await seen(ngo!)).toMatchObject([{ id: first!.id }]);
  expect((await owner.query("select from public.reports where guest_email = 'mother@example.test'")).rowCount).toBe(0);
});

test("a certificate keeps the name it was given to", async () => {
  const { rows } = await owner.query("insert into public.certificates (user_id, application_id) select user_id, id from public.applications where event_id = $1 and user_id = $2 returning code", [event, asha]);
  await owner.query(`update auth."user" set name = 'Someone Else' where id = $1`, [asha]);
  expect((await as<{ name: string }>("", "select name from public.check_certificate($1)", [rows[0].code]))[0]!.name).toBe("Asha Rao");
  await owner.query(`update auth."user" set name = 'Asha Rao' where id = $1`, [asha]);
});

test("the answers to the NGO's questions reach only that NGO, and are deleted a week after", async () => {
  const id = await newEvent(ngo!, 50);
  await owner.query("update public.events set questions = '{Which T-shirt size?,Do you swim?}' where id = $1", [id]);
  const join = (user: string, answers: unknown) => as(user, "select public.join_event($1, null, $2)", [id, JSON.stringify(answers)]);
  await expect(join(kabir!, [])).rejects.toThrow("QUESTIONS_CHANGED");
  await expect(join(kabir!, [{ q: "Do you swim?", a: "Yes" }, { q: "Which T-shirt size?", a: "M" }])).rejects.toThrow("QUESTIONS_CHANGED");
  await expect(join(kabir!, [{ q: "Which T-shirt size?", a: "M" }, { q: "Do you swim?", a: " " }])).rejects.toThrow("ANSWERS_REQUIRED");
  const answers = [{ q: "Which T-shirt size?", a: "M" }, { q: "Do you swim?", a: "Yes" }];
  await join(kabir!, answers);
  expect(await as(ngo!, "select answers from public.event_volunteers($1)", [id])).toEqual([{ answers }]);
  expect(await as(other!, "select answers from public.event_volunteers($1)", [id])).toEqual([]);
  expect((await as<{ d: { events_joined: unknown[] } }>(kabir!, "select public.my_data() as d"))[0]!.d.events_joined).toContainEqual(expect.objectContaining({ answers }));
  await owner.query("update public.events set starts_at = now() - interval '9 days', ends_at = now() - interval '8 days', closes_at = now() - interval '10 days' where id = $1", [id]);
  await auth.query("select auth.queue_reminders()");
  expect((await owner.query("select answers from public.applications where event_id = $1", [id])).rows).toEqual([{ answers: null }]);
});
