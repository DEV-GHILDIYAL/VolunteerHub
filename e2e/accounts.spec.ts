import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { linkFor, logIn, looksRight, newEmail, origin, password, person, script, signUp, sql, totp, verifiedNgo } from "./helpers";

test("sign up, confirm the email, log in and log out", async ({ page, request }) => {
  const email = newEmail();
  await page.goto("/");
  await page.getByRole("link", { name: "Create your account" }).click();
  await expect(page).toHaveURL("/sign-up");
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Date of birth").fill("1995-04-12");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  await logIn(page, email);
  await expect(page.getByRole("alert").filter({ hasText: "Confirm your email first" })).toBeVisible();

  await page.goto(await linkFor(request, email, "Confirm your email"));
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Confirm and log in" }).click();
  await expect(page).toHaveURL("/account");
  await expect(page.getByText(email).first()).toBeVisible();
  expect((await page.goto("/admin"))?.status()).toBe(404);

  await page.goto("/account");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("link", { name: "Sign up", exact: true })).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL("/login");
});

test("someone who signs up from an event comes back to it, also in another browser", async ({ page, browser, request }) => {
  test.setTimeout(90_000);
  const [ngo, email] = [await signUp(request), newEmail()];
  await verifiedNgo(ngo, "Beach Trust");
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, 'Read stories online', 'Education', repeat('Stories for children. ', 5), repeat('Read a story aloud. ', 5), now() + interval '72 hours', now() + interval '75 hours', now() + interval '70 hours',
       'online', 10, 'instant', 18, '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id where u.email = $1 returning id`,
    [ngo],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [event.id]);

  await page.goto(`/events/${event.id}`);
  await page.getByRole("main").getByRole("link", { name: "Create your account" }).click();
  await expect(page.getByText("After that you come back to the event.")).toBeVisible();
  await looksRight(page);
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Date of birth").fill("1995-04-12");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const other = await context.newPage();
  await other.goto(await linkFor(request, email, "Confirm your email"));
  await other.getByLabel("Password", { exact: true }).fill(password);
  await other.getByRole("button", { name: "Confirm and log in" }).click();
  await expect(other).toHaveURL(`/events/${event.id}`);
  await expect(other.getByRole("button", { name: "Join this event" })).toBeVisible();
  await context.close();
});

test("nobody can put another address in the confirmation email", async ({ request }) => {
  for (const callbackURL of ["/x", "/events/../x", "/account"]) {
    const email = newEmail();
    await request.post("/api/auth/sign-up/email", { data: { ...person(email), callbackURL } });
    expect(await linkFor(request, email, "Confirm your email")).not.toMatch(/next|x$/);
  }
  // Another website is refused before anything is saved or sent.
  for (const callbackURL of ["https://evil.example", "//evil.example"]) {
    const refused = await request.post("/api/auth/sign-up/email", { data: { ...person(newEmail()), callbackURL } });
    expect(refused.status()).toBe(403);
  }
  // "Send the link again" keeps the page too.
  const email = newEmail();
  await request.post("/api/auth/sign-up/email", { data: person(email) });
  expect(await linkFor(request, email, "Confirm your email")).not.toContain("next");
  await request.post("/api/auth/send-verification-email", { data: { email, callbackURL: "/ngo" } });
  await expect.poll(() => linkFor(request, email, "Confirm your email")).toContain("&next=%2Fngo");
});

test("an admin needs two-factor login", async ({ page, request }) => {
  test.slow();
  const email = await signUp(request);
  await expect(script("add", email)).rejects.toThrow(/two-factor/);

  await logIn(page, email);
  await page.getByText("Two-factor login", { exact: true }).click();
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Set up two-factor login" }).click();
  await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const key = (await page.getByText(/^([A-Z2-7]{4} )+[A-Z2-7]{1,4}$/).innerText()).replaceAll(" ", "");

  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Turn on two-factor login" }).click();
  await expect(page.getByText("That code is not right")).toBeVisible();
  await page.getByLabel("6-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Turn on two-factor login" }).click();
  await expect(page.getByText("On", { exact: true })).toBeVisible();
  await page.getByText("Two-factor login", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Turn off two-factor login" })).toBeVisible();

  await script("add", email);
  await page.goto("/admin");
  await expect(page).toHaveURL("/login?next=%2Fadmin");

  // The password alone must not open anything.
  await logIn(page, email);
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL("/login?next=%2Fadmin");

  await logIn(page, email);
  await page.getByLabel("6-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("link", { name: "Go to the admin area" }).click();
  await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible();

  // Turning two-factor off ends admin rights, so a stolen password cannot bring them back.
  await page.goto("/account");
  await page.getByText("Two-factor login", { exact: true }).click();
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Turn off two-factor login" }).click();
  await expect(page.getByText("Not set up")).toBeVisible();
  expect((await page.goto("/admin"))?.status()).toBe(404);
});

test("a backup code works once", async ({ page, request }) => {
  const email = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email, password } });
  const headers = { Origin: origin() };
  const setup = await (await request.post("/api/auth/two-factor/enable", { data: { password }, headers })).json();
  const key = new URL(setup.totpURI).searchParams.get("secret")!;
  expect((await request.post("/api/auth/two-factor/verify-totp", { data: { code: totp(key) }, headers })).status()).toBe(200);

  const useBackup = async () => {
    await page.context().clearCookies();
    await logIn(page, email);
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await page.getByLabel("Backup code").fill(setup.backupCodes[0]);
    await page.getByRole("button", { name: "Continue" }).click();
  };
  await useBackup();
  await expect(page).toHaveURL("/account");
  await useBackup();
  await expect(page.getByText("That backup code is not right")).toBeVisible();
});

test("a password reset ends every session and its link works once", async ({ page, request }) => {
  const email = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email, password } });
  expect((await request.get("/account")).url()).toContain("/account");

  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page).toHaveURL("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText("If that email has an account")).toBeVisible();

  const link = await linkFor(request, email, "Choose a new password");
  const choose = async () => {
    await page.goto(link);
    await page.getByLabel("New password").fill("another long password");
    await page.getByRole("button", { name: "Save new password" }).click();
  };
  await choose();
  await expect(page.getByText("Your new password is saved")).toBeVisible();
  expect((await request.get("/account")).url()).toContain("/login");
  await logIn(page, email);
  await expect(page.getByText("That email and password do not match")).toBeVisible();
  await logIn(page, email, "another long password");
  await expect(page).toHaveURL("/account");
  await choose();
  await expect(page.getByText("This link has expired or was already used")).toBeVisible();
});

test("someone under 18 is refused and nothing is saved", async ({ request }) => {
  const email = newEmail();
  const birthday = `${new Date().getFullYear() - 10}-01-01`;
  const refused = await request.post("/api/auth/sign-up/email", { data: { ...person(email), dateOfBirth: birthday } });
  expect(await refused.json()).toMatchObject({ code: "UNDER_18" });
  const login = await request.post("/api/auth/sign-in/email", { data: { email, password } });
  expect(await login.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
});

test("sign-up needs consent and refuses hidden characters in a name", async ({ request }) => {
  for (const [change, code] of [
    [{ acceptTerms: "true" }, "TERMS_REQUIRED"],
    [{ acceptTerms: undefined }, "TERMS_REQUIRED"],
    [{ name: "Asha\u202Egnp" }, "BAD_NAME"],
    [{ name: "   " }, "BAD_NAME"],
    [{ dateOfBirth: "2001-02-29" }, "BAD_BIRTH_DATE"],
    [{ password: "short" }, "PASSWORD_TOO_SHORT"],
  ] as const) {
    const response = await request.post("/api/auth/sign-up/email", { data: { ...person(newEmail()), ...change } });
    expect(await response.json()).toMatchObject({ code });
  }
});

test("answers do not show whether an email has an account", async ({ request }) => {
  const taken = await signUp(request);
  const shape = async (path: string, data: object) => {
    const response = await request.post(`/api/auth${path}`, { data });
    const body = JSON.stringify(await response.json(), (key, value) =>
      ["id", "email", "createdAt", "updatedAt"].includes(key) ? typeof value : value,
    );
    return `${response.status()} ${body}`;
  };
  const free = newEmail();
  expect(await shape("/sign-up/email", person(taken))).toBe(await shape("/sign-up/email", person(free)));
  expect(await shape("/request-password-reset", { email: taken })).toBe(await shape("/request-password-reset", { email: newEmail() }));
  const wrong = { password: "wrong password" };
  expect(await shape("/sign-in/email", { email: taken, ...wrong })).toBe(await shape("/sign-in/email", { email: newEmail(), ...wrong }));
  await linkFor(request, taken, "You already have an account");
});

test("extra fields cannot give anyone more rights", async ({ request }) => {
  const email = newEmail();
  await request.post("/api/auth/sign-up/email", {
    data: { ...person(email), emailVerified: true, twoFactorEnabled: true, role: "admin", id: "chosen" },
  });
  const login = await request.post("/api/auth/sign-in/email", { data: { email, password } });
  expect(await login.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
});

test("an email link alone does not confirm someone else's sign-up", async ({ request }) => {
  const email = newEmail();
  await request.post("/api/auth/sign-up/email", { data: person(email) });
  const link = await linkFor(request, email, "Confirm your email");
  const token = new URL(link).searchParams.get("token");
  await request.get(link);
  await request.get(`/api/auth/verify-email?token=${token}`);
  const wrong = await request.post("/api/auth/confirm-email", { data: { token, password: "the owner's own password" } });
  expect(await wrong.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  const login = await request.post("/api/auth/sign-in/email", { data: { email, password } });
  expect(await login.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });

  // The right password with a link that was changed must not work either.
  const forged = await request.post("/api/auth/confirm-email", { data: { token: `${token!.slice(0, -5)}AAAAA`, password } });
  expect(await forged.json()).toMatchObject({ code: "INVALID_TOKEN" });
  for (const bad of [undefined, "x", "a.b.c", 5]) {
    expect((await request.post("/api/auth/confirm-email", { data: { token: bad, password } })).status()).toBe(400);
  }
});

test("a stolen login cannot be used to guess the password", async ({ request }) => {
  const email = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email, password } });
  const guess = () =>
    request.post("/api/auth/two-factor/disable", { data: { password: "wrong password" }, headers: { Origin: origin() } });
  for (let tries = 0; tries < 10; tries++) expect((await guess()).status()).toBe(400);
  expect((await guess()).status()).toBe(429);
});

test("a stranger's wrong passwords do not lock the owner out", async ({ request }) => {
  const email = await signUp(request);
  const from = (address: string, pass: string) =>
    request.post("/api/auth/sign-in/email", { data: { email, password: pass }, headers: { "cf-connecting-ip": address } });
  const stranger = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
  for (let tries = 0; tries < 10; tries++) await from(stranger, "wrong password");
  expect((await from(stranger, password)).status()).toBe(429);
  expect((await from("192.0.2.7", password)).status()).toBe(200);
});

test("unused login endpoints are closed", async ({ request }) => {
  for (const path of ["/update-user", "/change-email", "/delete-user", "/two-factor/generate-backup-codes", "/sign-in/social", "/../auth/update-user"]) {
    expect((await request.post(`/api/auth${path}`, { data: {} })).status()).toBe(404);
  }
  expect((await request.get("/api/auth/get-session")).status()).toBe(404);
  expect((await request.get("/api/auth/list-sessions")).status()).toBe(404);
});

test("another website cannot act for someone who is logged in", async ({ request }) => {
  const email = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email, password } });
  const forged = await request.post("/api/auth/sign-out", { data: {}, headers: { Origin: "https://evil.example" } });
  expect(forged.status()).toBe(403);
  expect((await request.get("/account")).url()).toContain("/account");
});

test("a device cannot be remembered", async ({ request }) => {
  const response = await request.post("/api/auth/two-factor/verify-totp", { data: { code: "123456", trustDevice: true } });
  expect(await response.json()).toMatchObject({ code: "NOT_ALLOWED" });
});

test("ten wrong passwords lock the account, even for tries sent together", async ({ request }) => {
  const email = await signUp(request);
  const tries = await Promise.all(
    Array.from({ length: 14 }, () => request.post("/api/auth/sign-in/email", { data: { email, password: "wrong password" } })),
  );
  expect(tries.filter((response) => response.status() === 401)).toHaveLength(10);
  expect(tries.filter((response) => response.status() === 429)).toHaveLength(4);
  const right = await request.post("/api/auth/sign-in/email", { data: { email: email.toUpperCase(), password } });
  expect(await right.json()).toMatchObject({ code: "TOO_MANY_TRIES" });
});

test("one address cannot flood the login service", async ({ request }) => {
  const headers = { "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` };
  const statuses: number[] = [];
  for (let sent = 0; sent < 310; sent += 31) {
    const batch = Array.from({ length: 31 }, () => request.post("/api/auth/sign-out", { data: {}, headers }));
    statuses.push(...(await Promise.all(batch)).map((response) => response.status()));
  }
  expect(statuses.filter((status) => status === 429)).toHaveLength(10);
});
