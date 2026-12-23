import { randomUUID } from "node:crypto";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { makePicture } from "../lib/make-picture";
import { initials } from "../lib/pictures";

const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
const auth = new pg.Client({ connectionString: process.env.AUTH_DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngo, other, admin] = [randomUUID(), randomUUID(), randomUUID()];
const people = [ngo, other, admin];
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("a picture")]);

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
const save = async (user: string, kind = "logo", event: string | null = null, data = jpeg) =>
  (await as<{ ids: string[] | null }>(user, "select public.save_picture($1, $2, $3, $3) as ids", [kind, event, data]))[0]!.ids;
const mine = async (user: string) => (await as<{ id: string; kind: string; state: string; reason: string | null; event_id: string | null }>(user, "select id, kind, state, reason, event_id from public.pictures where ngo_id = $1 order by state", [ids.ngo]));
const review = (by: string, id: string, ok: boolean, reason: string | null = "Not yours") => as<{ owner: string }>(by, "select public.review_picture($1, $2, $3) as owner", [id, ok, reason]);
const ids = { ngo: "" };

async function newEvent(status = "draft", hours = 72) {
  const { rows } = await owner.query(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, sent_at, approved_at, published_at)
     select $1, 'Clean the beach', 'Health', repeat('a', 50), repeat('a', 50), s, s + interval '2 hours', s - interval '1 hour', 'online', 5, 'instant', 18, '{}', $2, now(),
       case when $2 = 'published' then now() end, case when $2 = 'published' then now() end from (select now() + $3 * interval '1 hour' as s) t returning id`,
    [ids.ngo, status, hours],
  );
  await owner.query("insert into public.event_private values ($1, 'Ravi', '9876543210', 'https://meet.example.org')", [rows[0].id]);
  return rows[0].id as string;
}
/** Three events took place with someone there. */
async function trusted() {
  for (let i = 0; i < 3; i++) await owner.query("update public.events set took_place = true where id = $1", [await newEvent("published", -100)]);
}

beforeAll(async () => {
  await Promise.all([app.connect(), auth.connect(), owner.connect()]);
  for (const id of people) await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Test', $2, '1990-01-01')`, [id, `${id}@example.test`]);
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
beforeEach(async () => {
  await owner.query("delete from public.ngos where owner_id = any($1)", [people]);
  const { rows } = await owner.query(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description, contact_phone, status, submitted_at, verified_until)
     select id, 'Test NGO', 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Secret address', '{Health}', 'Runs clinics', '9876543210', 'verified', now(), public.today() + 90
     from unnest($1::text[]) as id returning id, owner_id`,
    [people],
  );
  ids.ngo = rows.find((row) => row.owner_id === ngo).id;
});
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [people]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [people]);
  await Promise.all([app.end(), auth.end(), owner.end()]);
});

test("the logo of a new NGO waits for an admin, and nobody else sees it", async () => {
  expect(await save(ngo)).toContain(admin);
  for (const stranger of ["", other]) expect(await mine(stranger)).toEqual([]);
  const [logo] = await mine(ngo);
  expect(await mine(admin)).toMatchObject([{ state: "waiting" }]);
  for (const stranger of ["", other, ngo]) await expect(review(stranger, logo!.id, true)).rejects.toThrow("NOT_ALLOWED");
  expect(await review(admin, logo!.id, true)).toEqual([{ owner: ngo }]);
  expect(await mine("")).toMatchObject([{ state: "live" }]);
  // The old one stays until the new one is checked, and then it is gone.
  await save(ngo);
  await save(ngo);
  expect((await mine(ngo)).map(({ state }) => state)).toEqual(["live", "waiting"]);
  expect(await mine("")).toMatchObject([{ id: logo!.id }]);
  const next = (await mine(ngo)).find(({ state }) => state === "waiting")!;
  await review(admin, next.id, true);
  expect(await mine(ngo)).toMatchObject([{ id: next.id, state: "live" }]);
  await expect(review(admin, logo!.id, true)).rejects.toThrow("CHANGED");
});

test("an NGO we trust puts pictures online itself, and an admin can take one down", async () => {
  await trusted();
  expect(await save(ngo, "cover")).toBe(null);
  const [cover] = await mine("");
  expect(cover).toMatchObject({ kind: "cover", state: "live" });
  await expect(review(admin, cover!.id, false, " ")).rejects.toThrow("REASON_REQUIRED");
  await review(admin, cover!.id, false, "A child is in it");
  expect(await mine("")).toEqual([]);
  expect(await mine(ngo)).toMatchObject([{ state: "refused", reason: "A child is in it" }]);
  expect((await owner.query("select data, small from public.pictures where id = $1", [cover!.id])).rows).toEqual([{ data: null, small: null }]);
  await save(ngo, "cover");
  expect((await mine(ngo)).map(({ state }) => state)).toEqual(["live"]);
});

test("the picture of an event goes online together with it, as the admin saw it", async () => {
  const id = await newEvent("draft");
  expect(await save(ngo, "event", id)).toBe(null);
  expect(await mine(admin)).toEqual([]);
  await as(ngo, "select public.publish_event($1)", [id]);
  const sent = async () => (await owner.query("select sent_at::text as at from public.events where id = $1", [id])).rows[0].at;
  const read = await sent();
  expect(await mine(admin)).toHaveLength(1);
  expect(await mine("")).toEqual([]);
  // Another picture after the admin opened the page.
  await save(ngo, "event", id);
  await expect(as(admin, "select public.review_event($1, $2, 'approved', null)", [id, read])).rejects.toThrow("CHANGED");
  await expect(review(admin, (await mine(admin))[0]!.id, true)).rejects.toThrow("CHANGED");
  await as(admin, "select public.review_event($1, $2, 'approved', null)", [id, await sent()]);
  expect(await mine("")).toMatchObject([{ state: "live", event_id: id }]);
  // Online, a new NGO's next picture waits again.
  expect(await save(ngo, "event", id)).toContain(admin);
  expect((await mine("")).length).toBe(1);
  // A hidden event hides its picture.
  await as(admin, "select public.review_event($1, null, 'suspended', 'We look at it')", [id]);
  expect(await mine("")).toEqual([]);
  await expect(save(ngo, "event", id)).rejects.toThrow("EVENT_CLOSED");
});

test("a copy of an event takes the picture along, but never someone else's", async () => {
  const [from, to] = [await newEvent("draft"), await newEvent("draft")];
  await save(ngo, "event", from);
  await as(other, "select public.copy_picture($1, $2)", [from, to]);
  expect(await mine(ngo)).toHaveLength(1);
  await as(ngo, "select public.copy_picture($1, $2)", [from, to]);
  await as(ngo, "select public.copy_picture($1, $2)", [from, to]);
  expect((await mine(ngo)).map(({ event_id }) => event_id).sort()).toEqual([from, to].sort());
});

test("nobody touches the pictures of another NGO, or skips the functions", async () => {
  const id = await newEvent("draft");
  await save(ngo);
  const [logo] = await mine(ngo);
  await expect(save(other, "event", id)).rejects.toThrow("EVENT_CLOSED");
  await expect(save("", "logo")).rejects.toThrow("NGO_NOT_VERIFIED");
  await expect(save(ngo, "logo", id)).rejects.toThrow("EVENT_CLOSED");
  await expect(save(ngo, "logo", null, Buffer.from("<svg onload=alert(1)>"))).rejects.toThrow("BAD_PICTURE");
  await expect(as(other, "select public.remove_picture($1)", [logo!.id])).rejects.toThrow("CHANGED");
  await expect(as(ngo, "update public.pictures set state = 'live'")).rejects.toThrow(/permission denied/);
  await expect(as(ngo, "delete from public.pictures")).rejects.toThrow(/permission denied/);
  await as(ngo, "select public.remove_picture($1)", [logo!.id]);
  expect(await mine(ngo)).toEqual([]);
  // An admin does not decide about their own NGO.
  await save(admin);
  const { rows } = await owner.query("select p.id from public.pictures p join public.ngos n on n.id = p.ngo_id where n.owner_id = $1", [admin]);
  await expect(review(admin, rows[0].id, true)).rejects.toThrow("OWN_NGO");
  await owner.query("update public.ngos set status = 'suspended' where owner_id = $1", [ngo]);
  await expect(save(ngo)).rejects.toThrow("NGO_NOT_VERIFIED");
});

test("pictures go when the account goes, also when the NGO stays as an empty shell", async () => {
  const id = await newEvent("published", -100);
  await owner.query("insert into public.applications (event_id, user_id, status) values ($1, $2, 'attended')", [id, other]);
  await save(ngo);
  await auth.query("select auth.delete_account($1)", [ngo]);
  expect((await owner.query("select count(*)::int as n from public.pictures where ngo_id = $1", [ids.ngo])).rows).toEqual([{ n: 0 }]);
  expect((await owner.query("select status from public.ngos where id = $1", [ids.ngo])).rows).toEqual([{ status: "suspended" }]);
  await owner.query("delete from public.ngos where id = $1", [ids.ngo]);
  await owner.query(`delete from auth."user" where id = $1`, [ngo]);
  await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Test', $2, '1990-01-01')`, [ngo, `${ngo}@example.test`]);
});

test("visitors look through checked NGOs only", async () => {
  await owner.query("update public.ngos set status = 'submitted' where owner_id = $1", [other]);
  await newEvent("published");
  const rows = await as<{ id: string; coming: number }>("", "select id, coming from public.public_ngos(100, 0)");
  expect(rows.find(({ id }) => id === ids.ngo)).toMatchObject({ coming: 1 });
  const { rows: hidden } = await owner.query("select id from public.ngos where owner_id = $1", [other]);
  expect(rows.some(({ id }) => id === hidden[0].id)).toBe(false);
});

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#3377aa" } });
test("every picture is made anew, without the place where it was taken", async () => {
  const file = await photo(3000, 2000).withExif({ IFD3: { GPSLatitude: "15/1 29/1 0/1" }, IFD0: { Copyright: "secret" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  expect((await sharp(file).metadata()).exif).toBeDefined();
  const { data, small } = await makePicture("event", file);
  const about = await sharp(data).metadata();
  // Turned the right way up, and no larger than needed.
  expect([about.format, about.width, about.height, about.exif, about.orientation]).toEqual(["jpeg", 800, 1200, undefined, undefined]);
  expect((await sharp(small).metadata()).height).toBe(800);
  const logo = await makePicture("logo", await sharp({ create: { width: 300, height: 150, channels: 4, background: "#ff000000" } }).png().toBuffer());
  expect(await sharp(logo.data).metadata()).toMatchObject({ format: "webp", width: 320, height: 320, hasAlpha: false });
});

test("what is no picture, or not a fitting one, is refused in plain words", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>');
  const gif = await photo(900, 900).gif().toBuffer();
  for (const file of [Buffer.alloc(0), svg, gif, Buffer.from("%PDF-1.7")]) await expect(makePicture("event", file)).rejects.toThrow("not a JPG, PNG or WebP");
  await expect(makePicture("event", await photo(500, 400).png().toBuffer())).rejects.toThrow("at least 600 by 300");
  const cut = (await photo(1200, 800).jpeg().toBuffer()).subarray(0, 900);
  await expect(makePicture("event", cut)).rejects.toThrow("could not read this picture");
  // A small file that would unpack to far too much.
  const huge = await photo(12000, 9000).png().toBuffer();
  await expect(makePicture("event", huge)).rejects.toThrow("could not read this picture");
});

test("letters stand in for a missing logo", () => {
  expect(["Mandovi River Trust", "The Art of Giving", "Goonj", "सेवा भारती", "4 Paws"].map(initials)).toEqual(["MR", "AG", "G", "सेभा", "4P"]);
});
