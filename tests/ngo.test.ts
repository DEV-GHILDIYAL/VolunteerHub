import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { checks, documents, InputError, parseContact, parseDetails, parseReview } from "../lib/ngo";

const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const [ngoA, ngoB, admin] = [randomUUID(), randomUUID(), randomUUID()];
const pdf = Buffer.from("%PDF-1.7 test");
const allChecks = Object.keys(checks);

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

const start = (user: string, number: string) =>
  as(
    user,
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description)
     values ($1, 'Test NGO', 'trust', $2, 'Goa', '2010-01-01', 'Panaji', '{Health}', 'Runs clinics')`,
    [user, number],
  );
const ngo = async (user: string) => (await as(user, "select *, submitted_at::text as version, public.ngo_can_publish(id) as can from public.ngos where owner_id = $1", [user])).rows[0]!;
const upload = (user: string, kind = "registration", data = pdf) => as(user, "select public.save_document($1, $2)", [kind, data]);
const submit = (user: string) => as(user, "select public.submit_ngo()");

async function apply(user: string, number: string) {
  await start(user, number);
  await as(user, `update public.ngos set contact_name = 'Asha', contact_role = 'Trustee', contact_phone = '9876543210',
    complaints_name = 'Ravi', complaints_email = 'ravi@example.test' where owner_id = $1`, [user]);
  await upload(user);
  await upload(user, "authorisation");
  await submit(user);
}

async function review(by: string, of: string, decision: string, { ticks = allChecks, reason = "Because", notes = "Darpan, phone" } = {}, version?: string) {
  const { rows } = await owner.query("select id, submitted_at::text as version from public.ngos where owner_id = $1", [of]);
  return as(by, "select public.review_ngo($1, $2, $3, $4, $5, $6)", [rows[0].id, version ?? rows[0].version, decision, ticks, reason, notes]);
}

beforeAll(async () => {
  await Promise.all([app.connect(), owner.connect()]);
  for (const id of [ngoA, ngoB, admin]) {
    await owner.query(`insert into auth."user" (id, name, email, "dateOfBirth") values ($1, 'Test', $2, '1990-01-01')`, [id, `${id}@example.test`]);
  }
  await owner.query("insert into public.admins (user_id) values ($1)", [admin]);
});
beforeEach(() => owner.query("delete from public.ngos where owner_id = any($1)", [[ngoA, ngoB, admin]]));
afterAll(async () => {
  await owner.query(`delete from auth."user" where id = any($1)`, [[ngoA, ngoB, admin]]);
  await owner.query("delete from public.audit_log where actor_id = any($1)", [[ngoA, ngoB, admin]]);
  await Promise.all([app.end(), owner.end()]);
});

test("an NGO can publish only after an admin approves it, and only until the approval ends", async () => {
  await apply(ngoA, randomUUID());
  expect((await ngo(ngoA)).can).toBe(false);
  await review(admin, ngoA, "verified");
  expect(await ngo(ngoA)).toMatchObject({ status: "verified", can: true });

  await owner.query("update public.ngos set verified_until = public.today() - 1 where owner_id = $1", [ngoA]);
  expect((await ngo(ngoA)).can).toBe(false);
  await owner.query("update public.ngos set verified_until = public.today() where owner_id = $1", [ngoA]);
  expect((await ngo(ngoA)).can).toBe(true);

  await review(admin, ngoA, "suspended");
  expect((await ngo(ngoA)).can).toBe(false);
  await expect(as(ngoA, "select public.reopen_ngo()")).rejects.toThrow("NOT_OPEN");
  await review(admin, ngoA, "reinstated");
  expect((await ngo(ngoA)).can).toBe(true);
  await as(ngoA, "select public.reopen_ngo()");
  expect(await ngo(ngoA)).toMatchObject({ status: "draft", can: false });
});

test("approval ends when the registration ends", async () => {
  await apply(ngoA, randomUUID());
  await owner.query("update public.ngos set expires_on = public.today() + 30 where owner_id = $1", [ngoA]);
  await review(admin, ngoA, "verified");
  const { rows } = await owner.query("select verified_until = expires_on as same from public.ngos where owner_id = $1", [ngoA]);
  expect(rows[0].same).toBe(true);
});

test("an NGO cannot approve itself or change what decides its status", async () => {
  await apply(ngoA, randomUUID());
  for (const change of ["status = 'verified'", "verified_until = '2099-01-01'", "submitted_at = now()", "appealed = false", "owner_id = 'x'"]) {
    await expect(as(ngoA, `update public.ngos set ${change} where owner_id = $1`, [ngoA])).rejects.toThrow(/permission denied/);
  }
  await expect(review(ngoA, ngoA, "verified")).rejects.toThrow("NOT_ALLOWED");
  await expect(review(ngoB, ngoA, "verified")).rejects.toThrow("NOT_ALLOWED");
  await expect(as(ngoA, "delete from public.ngos")).rejects.toThrow(/permission denied/);
  await expect(as(ngoB, `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description)
    values ($1, 'x', 'trust', '1', 'Goa', '2010-01-01', 'x', '{Health}', 'x')`, [admin])).rejects.toThrow(/row-level security/);
});

test("nothing can be changed while the application is being checked", async () => {
  await apply(ngoA, randomUUID());
  expect((await as(ngoA, "update public.ngos set legal_name = 'Other' where owner_id = $1", [ngoA])).rowCount).toBe(0);
  await expect(upload(ngoA)).rejects.toThrow("NOT_OPEN");
  await expect(submit(ngoA)).rejects.toThrow("NOT_OPEN");
  const { rows } = await as(ngoA, "select id from public.ngo_documents");
  await expect(as(ngoA, "select public.remove_document($1)", [rows[0]!.id])).rejects.toThrow("NOT_OPEN");
});

test("another person sees nothing, and an admin only what was sent", async () => {
  await start(ngoA, randomUUID());
  await upload(ngoA);
  const id = (await as(ngoA, "select id from public.ngo_documents")).rows[0]!.id;
  const seen = async (user: string) => [
    (await as(user, "select id from public.ngos where owner_id = $1", [ngoA])).rowCount,
    (await as(user, "select id from public.ngo_documents where id = $1", [id])).rowCount,
    (await as(user, "select * from public.open_document($1)", [id])).rowCount,
  ];
  expect(await seen(ngoA)).toEqual([1, 1, 1]);
  expect(await seen(ngoB)).toEqual([0, 0, 0]);
  expect(await seen("")).toEqual([0, 0, 0]);
  expect(await seen(admin)).toEqual([0, 0, 0]);
  await expect(as(ngoB, "select public.remove_document($1)", [id])).rejects.toThrow("NOT_OPEN");

  await owner.query("update public.ngos set submitted_at = now() where owner_id = $1", [ngoA]);
  expect(await seen(admin)).toEqual([1, 1, 1]);
  expect(await seen(ngoB)).toEqual([0, 0, 0]);
});

test("each opened file is recorded, and the website cannot read or change the record", async () => {
  await apply(ngoA, randomUUID());
  const id = (await as(admin, "select d.id from public.ngo_documents d join public.ngos n on n.id = ngo_id where owner_id = $1 and d.kind = 'registration'", [ngoA])).rows[0]!.id;
  await as(admin, "select * from public.open_document($1)", [id]);
  const { rows } = await owner.query("select action, detail from public.audit_log where actor_id = $1 order by id desc limit 1", [admin]);
  expect(rows).toEqual([{ action: "document.open", detail: "registration" }]);
  for (const sql of ["select * from public.audit_log", "delete from public.audit_log", "select data from public.ngo_documents"]) {
    await expect(as(admin, sql)).rejects.toThrow(/permission denied/);
  }
});

test("only real PDF, JPG and PNG files up to 5 MB are kept", async () => {
  await start(ngoA, randomUUID());
  for (const bad of ["<svg onload=alert(1)>", "MZ", "", " %PDF-1.7"]) {
    await expect(upload(ngoA, "registration", Buffer.from(bad))).rejects.toThrow("BAD_FILE");
  }
  await expect(upload(ngoA, "aadhaar")).rejects.toThrow(/check constraint/);
  const largest = Buffer.alloc(5 * 1024 * 1024);
  pdf.copy(largest);
  await upload(ngoA, "registration", largest);
  await expect(upload(ngoA, "registration", Buffer.concat([largest, pdf]))).rejects.toThrow("TOO_BIG");
  await upload(ngoA);
  expect((await as(ngoA, "select size from public.ngo_documents")).rows).toEqual([{ size: pdf.length }]);
});

test("an unfinished or expired application cannot be sent", async () => {
  await start(ngoA, randomUUID());
  await expect(submit(ngoA)).rejects.toThrow("NOT_COMPLETE");
  await as(ngoA, `update public.ngos set contact_name = 'A', contact_role = 'B', contact_phone = '9876543210', complaints_name = 'C',
    complaints_email = 'c@example.test', expires_on = public.today() where owner_id = $1`, [ngoA]);
  await upload(ngoA);
  await expect(submit(ngoA)).rejects.toThrow("NOT_COMPLETE");
  await upload(ngoA, "authorisation");
  await expect(submit(ngoA)).rejects.toThrow("EXPIRED");
});

test("an approval needs every check, notes and the documents", async () => {
  await apply(ngoA, randomUUID());
  await expect(review(admin, ngoA, "verified", { ticks: allChecks.slice(1) })).rejects.toThrow("CHECKS_REQUIRED");
  await expect(review(admin, ngoA, "verified", { notes: " " })).rejects.toThrow("NOTES_REQUIRED");
  await expect(review(admin, ngoA, "rejected", { reason: "" })).rejects.toThrow("REASON_REQUIRED");
  await expect(review(admin, ngoA, "suspended")).rejects.toThrow("CHANGED");
  await owner.query("delete from public.ngo_documents d using public.ngos n where n.id = ngo_id and owner_id = $1 and d.kind = 'authorisation'", [ngoA]);
  await expect(review(admin, ngoA, "verified")).rejects.toThrow("NOT_COMPLETE");
  expect((await ngo(ngoA)).status).toBe("submitted");
});

test("an admin cannot decide about a version they have not seen, or about their own NGO", async () => {
  await apply(ngoA, randomUUID());
  const old = (await ngo(ngoA)).version;
  await review(admin, ngoA, "changes_requested");
  await submit(ngoA);
  await expect(review(admin, ngoA, "verified", {}, old)).rejects.toThrow("CHANGED");
  await apply(admin, randomUUID());
  await expect(review(admin, admin, "verified")).rejects.toThrow("OWN_NGO");
});

test("one registration cannot be approved twice, however it is typed", async () => {
  const number = randomUUID();
  await apply(ngoA, number);
  await apply(ngoB, number.toUpperCase().replaceAll("-", " / "));
  await review(admin, ngoA, "verified");
  await expect(review(admin, ngoB, "verified")).rejects.toThrow("DUPLICATE");
  await review(admin, ngoA, "suspended");
  await expect(review(admin, ngoB, "verified")).rejects.toThrow("DUPLICATE");
});

test("a rejected NGO can appeal once", async () => {
  await apply(ngoA, randomUUID());
  await review(admin, ngoA, "rejected");
  await as(ngoA, "select public.reopen_ngo()");
  await submit(ngoA);
  await review(admin, ngoA, "rejected");
  await expect(as(ngoA, "select public.reopen_ngo()")).rejects.toThrow("NOT_OPEN");
});

test("private notes stay with the admins", async () => {
  await apply(ngoA, randomUUID());
  await review(admin, ngoA, "changes_requested");
  expect((await as(ngoA, "select * from public.ngo_reviews")).rows).toEqual([]);
  expect((await as(admin, "select notes from public.ngo_reviews r join public.ngos n on n.id = ngo_id where owner_id = $1", [ngoA])).rows).toEqual([{ notes: "Darpan, phone" }]);
});

test("the lists in the code match the database", async () => {
  await start(ngoA, randomUUID());
  for (const kind of Object.keys(documents)) await upload(ngoA, kind);
  for (const kind of ["trust", "society", "section8"]) await as(ngoA, "update public.ngos set kind = $2 where owner_id = $1", [ngoA, kind]);
});

const form = (values: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) for (const one of [value].flat()) data.append(name, one);
  return data;
};
const details = {
  legal_name: " Test NGO ", kind: "trust", registration_number: "MH/12", state: "Goa", registered_on: "2010-01-01",
  address: "Line 1\r\nLine 2", causes: ["Health", "Health"], description: "Clinics", website: "example.org",
};

test("details are cleaned", () => {
  expect(parseDetails(form(details), "2026-12-23")).toMatchObject({
    legal_name: "Test NGO", address: "Line 1\nLine 2", causes: ["Health"], website: "https://example.org/", expires_on: null, darpan_id: null,
  });
});

test.each([
  [{ legal_name: "" }], [{ legal_name: "a\u202Eb" }], [{ legal_name: "a\nb" }], [{ legal_name: "a".repeat(201) }],
  [{ kind: "toString" }], [{ state: "Atlantis" }], [{ registration_number: "--" }],
  [{ registered_on: "2026-12-24" }], [{ registered_on: "2010-02-30" }], [{ expires_on: "2026-12-23" }],
  [{ causes: [] }], [{ causes: ["Crypto"] }], [{ causes: ["Animals", "Children", "Disability", "Education", "Health", "Women"] }],
  [{ website: "http://example.org" }], [{ website: "javascript://example.org/%0aalert(1)" }], [{ website: "https://user@example.org" }],
])("bad details are refused: %j", (change) => {
  expect(() => parseDetails(form({ ...details, ...change }), "2026-12-23")).toThrow(InputError);
});

test("contact and review input is checked", () => {
  const contact = { contact_name: "A", contact_role: "B", contact_phone: "+91 98765-43210", complaints_name: "C", complaints_email: "c@example.org" };
  expect(parseContact(form(contact)).contact_phone).toBe("+919876543210");
  expect(() => parseContact(form({ ...contact, contact_phone: "12ab" }))).toThrow(InputError);
  expect(() => parseContact(form({ ...contact, complaints_email: "c@x" }))).toThrow(InputError);
  expect(() => parseReview(form({ decision: "constructor" }))).toThrow(InputError);
  expect(parseReview(form({ decision: "verified", checks: ["record", "made-up"] })).checks).toEqual(["record"]);
});
