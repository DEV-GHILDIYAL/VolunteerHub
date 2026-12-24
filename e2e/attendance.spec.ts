import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { linkFor, logIn, logInAdmin, looksRight, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

// Set when a test makes its event, so that a new minute on the clock changes nothing.
let begun = 0;
const clock = (minutesAgo: number) =>
  new Date(begun - minutesAgo * 60_000).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

test("an NGO records attendance, the volunteer gets hours and a certificate, and an admin can take them back", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const title = `Clean the beach ${id}`;
  const [ngo, came, absent] = [await signUp(request), await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await sql(`update auth."user" set name = 'Kabir Shah' where email = $1`, [absent]);
  // It began 4 hours ago and ended an hour ago.
  begun = Date.now();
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
  await expect(page.getByText("Nothing is recorded for 1 person: Kabir Shah.")).toBeVisible();
  // One tap, also with times filled in, and Undo brings them back.
  await kabir.getByRole("button", { name: "Came the whole time" }).click();
  await kabir.getByRole("button", { name: "Did not come" }).click();
  await kabir.getByRole("button", { name: "Undo" }).click();
  await expect(kabir.getByLabel("Arrived")).toHaveValue(clock(240));
  await expect(kabir.getByLabel("Left")).toHaveValue(clock(60));
  await kabir.getByRole("button", { name: "Did not come" }).click();
  await expect(page.getByText("Nothing is recorded")).toHaveCount(0);
  await expect(page.getByText("saved, but not submitted")).toBeVisible();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit the list" }).click();
  await expect(page.getByText("The list is submitted. People who got hours: 1. Absent: 1.")).toBeVisible();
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
  await expect(page.getByText("Bring more water")).toHaveCount(0);
  await expect(page.getByText("you see it here once five people have answered")).toBeVisible();
  await expect(page.getByText("Over, attendance done")).toBeVisible();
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
  await expect(admin.getByText("Bring more water")).toBeVisible();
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

/** An event that ended an hour ago, with these people confirmed. */
async function pastEvent(ngo: string, title: string, people: string[]) {
  begun = Date.now();
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s - interval '4 hours', s - interval '1 hour', s - interval '6 hours',
       'online', 10, 'instant', 18, '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) as s) t where u.email = $1 returning id`,
    [ngo, title],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [event.id]);
  await sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'confirmed', now() - interval '2 days' from auth."user" where email = any($2)`, [event.id, people]);
  return event.id as string;
}
const submit = async (page: Page) => {
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit the list" }).click();
};

test("nothing unsaved is lost, and two phones do not overwrite each other", async ({ page, context, request }) => {
  test.setTimeout(120_000);
  const id = randomUUID().slice(0, 8);
  const [ngo, first, second] = [await signUp(request), await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await sql(`update auth."user" set name = 'Vikas Naik' where email = $1`, [second]);
  const event = await pastEvent(ngo, `Clean the beach ${id}`, [first, second]);
  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(`/ngo/events/${event}/attendance`);
  const row = (where: Page, name: string) => where.getByRole("listitem").filter({ hasText: name });
  const asha = row(page, "Asha Rao");
  const vikas = row(page, "Vikas Naik");

  await asha.getByLabel("Arrived").fill(clock(240));
  await asha.getByLabel("Left").focus();
  await submit(page);
  await expect(page.getByText("Not submitted. Add when they left: Asha Rao.")).toBeVisible();
  await context.setOffline(true);
  await asha.getByLabel("Left").fill(clock(60));
  await asha.getByLabel("Left").blur();
  await expect(asha.getByText("This is not saved yet")).toBeVisible();
  await looksRight(page);
  await submit(page);
  await expect(page.getByText("Not submitted. These people are not saved yet: Asha Rao.")).toBeVisible();
  // It saves by itself when the internet is back.
  await context.setOffline(false);
  await expect(asha.getByText("This is not saved yet")).toHaveCount(0);

  const other = await context.newPage();
  await other.goto(`/ngo/events/${event}/attendance`);
  await row(other, "Vikas Naik").getByRole("button", { name: "Came the whole time" }).click();
  await expect(other.getByText("saved, but not submitted")).toBeVisible();
  await vikas.getByRole("button", { name: "Did not come" }).click();
  await expect(vikas.getByText(`Someone else changed this: ${clock(240)} to ${clock(60)}.`)).toBeVisible();
  await expect(vikas.getByLabel("Left")).toHaveValue(clock(60));
  await looksRight(page);
  await vikas.getByRole("button", { name: "Did not come" }).click();
  await expect(vikas.getByText("Someone else changed this")).toHaveCount(0);
  // The other phone still shows him as there.
  await submit(other);
  await expect(other.getByText("Someone else changed this list after you opened it.")).toBeVisible();
  expect(await sql("select count(*)::int as given from public.reward_ledger l join public.applications a on a.id = l.application_id where a.event_id = $1", [event])).toEqual([{ given: 0 }]);
  await submit(page);
  await expect(page.getByText("The list is submitted. People who got hours: 1. Absent: 1.")).toBeVisible();
  await expect(asha.getByText("3 hours given")).toBeVisible();

  await asha.getByLabel("Arrived").fill("");
  await asha.getByLabel("Left").fill("");
  await asha.getByLabel("Left").blur();
  await expect(asha.getByText("Empty now. When you submit, this is taken back: 3 hours given.")).toBeVisible();
  await page.context().clearCookies();
  await submit(page);
  await expect(page.getByText("You were logged out, and this is not saved yet.").first()).toBeVisible();
});
