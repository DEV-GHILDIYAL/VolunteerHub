import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";

const inbox = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";
export const password = "a long enough password";
export const origin = () => new URL(test.info().project.use.baseURL!).origin;
export const newEmail = () => `${randomUUID()}@example.test`;
export const person = (email: string) => ({ name: "Asha Rao", email, password, dateOfBirth: "1995-04-12", acceptTerms: true });
const run = promisify(execFile);
export const script = (action: string, email: string) => run("node", ["scripts/admin.mjs", action, email]);

/** Runs SQL as the owner of the test database, for what no page can do. */
export async function sql(text: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}
/** Admins get one email an hour for each kind, and the other tests may have used it. */
export const clearLimit = (key: string) => sql("delete from auth.limits where key = $1", [key]);

export const india = (hours: number) =>
  new Date(Date.now() + hours * 3600_000).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16).replace(" ", "T");

/** The NGO check has its own test, so other tests start after it. */
export async function verifiedNgo(email: string, name: string) {
  const [ngo] = await sql(
    `insert into public.ngos (owner_id, legal_name, kind, registration_number, state, registered_on, address, causes, description,
       contact_phone, status, submitted_at, verified_until)
     select id, $2, 'trust', gen_random_uuid()::text, 'Goa', '2010-01-01', 'Secret address', '{Environment}', 'Cleans beaches every month.',
       '9876500000', 'verified', now(), public.today() + 90 from auth."user" where email = $1 returning id`,
    [email, name],
  );
  await sql("insert into public.ngo_reviews (ngo_id, decision, checks) values ($1, 'verified', '{}')", [ngo.id]);
}

/** An account with two-factor login that may enter the admin area. Returns its email and key. */
export async function signUpAdmin(request: APIRequestContext) {
  const email = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email, password } });
  const headers = { Origin: origin() };
  const setup = await (await request.post("/api/auth/two-factor/enable", { data: { password }, headers })).json();
  const key = new URL(setup.totpURI).searchParams.get("secret")!;
  await request.post("/api/auth/two-factor/verify-totp", { data: { code: totp(key) }, headers });
  await script("add", email);
  return { email, key };
}

export async function logInAdmin(page: Page, { email, key }: { email: string; key: string }) {
  await logIn(page, email);
  await page.getByLabel("6-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/account");
}

export async function looksRight(page: Page) {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

/** Waits for an email and returns the link in it. */
export async function linkFor(request: APIRequestContext, email: string, subject: string) {
  let id = "";
  await expect
    .poll(async () => {
      const query = encodeURIComponent(`to:"${email}" subject:"${subject}"`);
      id = (await (await request.get(`${inbox}/api/v1/search?query=${query}`)).json()).messages[0]?.ID ?? "";
      return id;
    })
    .not.toBe("");
  const message = await (await request.get(`${inbox}/api/v1/message/${id}`)).json();
  return message.Text.match(/https?:\/\/\S+/)[0] as string;
}

export async function signUp(request: APIRequestContext) {
  const email = newEmail();
  expect((await request.post("/api/auth/sign-up/email", { data: person(email) })).status()).toBe(200);
  const token = new URL(await linkFor(request, email, "Confirm your email")).searchParams.get("token");
  expect((await request.post("/api/auth/confirm-email", { data: { token, password } })).status()).toBe(200);
  await request.post("/api/auth/sign-out", { data: {}, headers: { Origin: origin() } });
  return email;
}

export async function logIn(page: Page, email: string, pass = password) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(pass);
  await page.getByRole("button", { name: "Log in" }).click();
}

export function totp(base32: string) {
  const bits = [...base32].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const start = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(start) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
