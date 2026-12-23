import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { linkFor, logIn, logInAdmin, looksRight, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

const clock = (minutesAgo: number) =>
  new Date(Date.now() - minutesAgo * 60_000).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

test("an NGO records attendance, the volunteer gets hours and a certificate, and an admin can take them back", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const title = `Clean the beach ${id}`;
  const [ngo, came, absent] = [await signUp(request), await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await sql(`update auth."user" set name = 'Kabir Shah' where email = $1`, [absent]);
  // It began 4 hours ago and ended an hour ago.
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s - interval '4 hours', s - interval '1 hour', s - interval '6 hours',
       'online', 10, 'instant', 18, '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) as s) t where u.email = $1 returning id`,
    [ngo, title],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [event.id]);
  await sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'confirmed', now() - interval '2 days' from auth."user" where email = any($2)`, [event.id, [came, absent]]);

  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(`/ngo/events/${event.id}`);
  await page.getByRole("link", { name: "Attendance list" }).click();
  await expect(page.getByRole("heading", { name: "Attendance", exact: true })).toBeVisible();
  await looksRight(page);
  const asha = page.getByRole("listitem").filter({ hasText: "Asha Rao" });
  const kabir = page.getByRole("listitem").filter({ hasText: "Kabir Shah" });
  await asha.getByLabel("Arrived").fill(clock(240));
  await asha.getByLabel("Left").fill(clock(245));
  await asha.getByLabel("Left").blur();
  await expect(asha.getByText("The time someone left must be after")).toBeVisible();
  await asha.getByLabel("Left").fill(clock(100));
  await kabir.getByRole("button", { name: "Did not come" }).click();
  await expect(page.getByText("saved, but not submitted")).toBeVisible();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit the list" }).click();
  await expect(page.getByText("The list is submitted")).toBeVisible();
  // 140 minutes, rounded down.
  await expect(asha.getByText("2 hours 15 minutes given")).toBeVisible();
  await expect(kabir.getByText("Marked as absent")).toBeVisible();
  await linkFor(request, absent, "You were marked as absent");

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const volunteer = await context.newPage();
  await logIn(volunteer, came);
  await expect(volunteer).toHaveURL("/account");
  await volunteer.goto(await linkFor(request, came, "Your hours are recorded"));
  await expect(volunteer.getByText("2 hours 15 minutes").first()).toBeVisible();
  await looksRight(volunteer);
  await volunteer.getByRole("link", { name: title }).click();
  await expect(volunteer.getByText("Valid. We checked it just now.")).toBeVisible();
  await expect(volunteer.getByText("Asha Rao")).toBeVisible();
  await looksRight(volunteer);
  const certificate = volunteer.url();
  // It prints on one sheet. Each page of a PDF file has one of these marks.
  const pdf = (await volunteer.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
  await volunteer.goto(`/events/${event.id}`);
  await looksRight(volunteer);
  await volunteer.getByLabel("Your rating").selectOption("Good");
  await volunteer.getByLabel("Anything to add?").fill("Bring more water");
  await volunteer.getByRole("button", { name: "Send feedback" }).click();
  await expect(volunteer.getByText("Thank you for your feedback.")).toBeVisible();
  await page.goto(`/ngo/events/${event.id}`);
  await expect(page.getByText("Bring more water")).toBeVisible();
  await looksRight(page);

  // Anyone can check it, without an account.
  const visitorContext = await browser.newContext({ viewport: page.viewportSize() });
  const visitor = await visitorContext.newPage();
  await visitor.goto("/certificates");
  await looksRight(visitor);
  await visitor.getByLabel("Code").fill("0000-0000-0000-0000");
  await visitor.getByRole("button", { name: "Check" }).click();
  await expect(visitor.getByRole("heading", { name: "We do not know this code" })).toBeVisible();
  await looksRight(visitor);
  await visitor.goto(certificate);
  await expect(visitor.getByText("Valid. We checked it just now.")).toBeVisible();
  expect(await visitor.content()).not.toContain(came);
  expect((await visitor.goto(`/ngo/events/${event.id}/attendance`))!.url()).toContain("/login");

  const account = await signUpAdmin(request);
  const adminContext = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await adminContext.newPage();
  await logInAdmin(admin, account);
  await admin.goto(`/admin/events/${event.id}`);
  await admin.getByLabel("Whose hours?").selectOption({ label: "Asha Rao" });
  await admin.getByLabel("Why?").fill("She was not there");
  await looksRight(admin);
  await admin.getByRole("button", { name: "Take the hours back" }).click();
  await expect(admin.getByText("taken back")).toBeVisible();
  await visitor.goto(certificate);
  await expect(visitor.getByRole("heading", { name: "Not valid any more" })).toBeVisible();
  await linkFor(request, came, "Your hours were taken back");
  await script("remove", account.email);
  for (const other of [context, visitorContext, adminContext]) await other.close();
});
