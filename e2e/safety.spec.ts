import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { linkFor, logIn, logInAdmin, looksRight, password, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

async function event(ngo: string, title: string, hours: number) {
  const [row] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s, s + interval '3 hours', s - interval '2 hours', 'online', 10, 'instant', 18, '{}',
       'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) + $3 * interval '1 hour' as s) t where u.email = $1 returning id`,
    [ngo, title, hours],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [row.id]);
  return row.id as string;
}
const place = (eventId: string, email: string) =>
  sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'confirmed', now() from auth."user" where email = $2`, [eventId, email]);

test("a visitor reports an event, an NGO reports a volunteer, and an admin acts on both", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const title = `Clean the beach ${id}`;
  const [ngo, volunteer] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await sql(`update auth."user" set name = $2 where email = $1`, [volunteer, `Kabir ${id}`]);
  const eventId = await event(ngo, title, 72);
  await place(eventId, volunteer);

  await page.goto(`/events/${eventId}`);
  await page.getByRole("link", { name: "Report this event" }).click();
  await looksRight(page);
  await page.getByRole("link", { name: "log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await page.getByLabel("Email").fill(volunteer);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(`/report?event=${eventId}`);
  await expect(page.getByText(title)).toBeVisible();
  await page.getByRole("radio", { name: "Unsafe place or work" }).check();
  await page.getByLabel("What happened?").fill(`There is broken glass everywhere ${id}`);
  await looksRight(page);
  await page.getByRole("button", { name: "Send the report" }).click();
  await expect(page.getByText(/Its number is R-[0-9A-F]{8}/)).toBeVisible();

  const ngoContext = await browser.newContext({ viewport: page.viewportSize() });
  const manager = await ngoContext.newPage();
  await logIn(manager, ngo);
  await expect(manager).toHaveURL("/account");
  await manager.goto(`/ngo/events/${eventId}/volunteers`);
  await manager.getByRole("link", { name: `Report Kabir ${id}` }).click();
  await manager.getByRole("radio", { name: "Harassment or violence" }).check();
  await manager.getByLabel("What happened?").fill(`He threatened our coordinator ${id}`);
  await manager.getByRole("button", { name: "Send the report" }).click();
  await expect(manager.getByText(/Its number is/)).toBeVisible();

  const account = await signUpAdmin(request);
  const adminContext = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await adminContext.newPage();
  await logInAdmin(admin, account);
  await admin.goto("/admin");
  await looksRight(admin);
  await admin.getByRole("link", { name: /Open reports/ }).click();
  await looksRight(admin);
  const about = admin.getByRole("listitem").filter({ hasText: `threatened our coordinator ${id}` });
  await about.getByRole("button", { name: "Suspend this volunteer" }).click();
  await about.getByLabel("Why?").fill("Two witnesses");
  await about.getByRole("button", { name: "Suspend the account" }).click();
  await expect(about.getByText("(suspended)")).toBeVisible();
  await linkFor(request, volunteer, "Your account is suspended");
  await page.goto("/account");
  await expect(page).toHaveURL("/login");
  await logIn(page, volunteer);
  await expect(page.getByText("This account is suspended after a report")).toBeVisible();

  const glass = admin.getByRole("listitem").filter({ hasText: `broken glass everywhere ${id}` });
  await glass.getByRole("button", { name: "Answer and close" }).click();
  await glass.getByLabel("Your answer").fill("We asked the NGO to clean the place first.");
  await glass.getByRole("button", { name: "Send the answer and close" }).click();
  await expect(glass).toHaveCount(0);
  await about.getByRole("button", { name: "End the suspension" }).click();
  await about.getByLabel("Why?").fill("It was another person");
  await about.getByRole("button", { name: "End the suspension" }).click();
  await expect(about.getByText("(suspended)")).toHaveCount(0);
  await admin.goto("/admin/log");
  await expect(admin.getByText("person.unsuspend").first()).toBeVisible();
  await looksRight(admin);
  await logIn(page, volunteer);
  await expect(page).toHaveURL("/account");
  await page.goto("/report");
  await expect(page.getByText("We asked the NGO to clean the place first.")).toBeVisible();
  expect((await page.goto("/admin/reports"))!.status()).toBe(404);
  await script("remove", account.email);
  await ngoContext.close();
  await adminContext.close();
});

test("a person downloads their data and deletes their account", async ({ page, request }) => {
  test.setTimeout(120_000);
  const id = randomUUID().slice(0, 8);
  const [ngo, volunteer] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const eventId = await event(ngo, `Clean the beach ${id}`, 72);
  await place(eventId, volunteer);
  expect((await request.get("/api/my-data")).status()).toBe(401);

  await logIn(page, volunteer);
  await expect(page).toHaveURL("/account");
  await looksRight(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download a copy" }).click()]);
  const data = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(data.account.email).toBe(volunteer);
  expect(data.events_joined[0].event).toBe(`Clean the beach ${id}`);

  await page.getByRole("link", { name: "Delete your account" }).click();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByLabel("Your password", { exact: true }).fill("not the right one");
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByText("That password is not right.")).toBeVisible();
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page).toHaveURL("/goodbye");
  await linkFor(request, volunteer, "Your account is deleted");
  await logIn(page, volunteer);
  await expect(page.getByText("That email and password do not match.")).toBeVisible();
  expect((await sql("select confirmed_count from public.events where id = $1", [eventId]))[0].confirmed_count).toBe(0);

  // Someone who runs an NGO with a coming event cannot leave its volunteers alone.
  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto("/account/delete");
  await page.getByRole("checkbox").check();
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByText("Your NGO has coming events")).toBeVisible();
});
