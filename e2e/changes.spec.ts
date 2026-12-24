import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { clearLimit, india, linkFor, logIn, logInAdmin, looksRight, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

/** A published event in person, starting in `hours`. */
async function newEvent(ngo: string, title: string, { hours = 72, join_type = "instant" } = {}) {
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state, pin, capacity, join_type,
       minimum_age, risks, first_aid, women_facilities, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s, s + interval '3 hours', s - interval '2 hours', 'in_person',
       'Miramar circle', 'Panaji', 'Goa', '403001', 10, $4, 18, 'Sun', 'Kit with Ravi', 'Toilet at the circle', '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) + $3 * interval '1 hour' as s) t where u.email = $1 returning id`,
    [ngo, title, hours, join_type],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', null)", [event.id]);
  return event.id as string;
}
const place = (event: string, email: string, status = "confirmed") =>
  sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, $3, now() from auth."user" where email = $2`, [event, email, status]);
async function start(page: Page, email: string) {
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
}

test("a new NGO's change waits beside the event, and two tabs cannot overwrite each other", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const title = `Clean the beach ${id}`;
  const [ngo, asha] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const adminAccount = await signUpAdmin(request);
  const event = await newEvent(ngo, title);
  await place(event, asha);

  await start(page, ngo);
  await page.goto(`/ngo/events/${event}/edit`);
  await looksRight(page);
  const old = await page.context().newPage();
  await old.goto(`/ngo/events/${event}/edit`);
  await page.getByLabel("Place", { exact: true }).fill("Caranzalem circle");
  await page.getByLabel("Coordinator’s phone number").fill("9000000000");
  await clearLimit("admin-mail:event");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText("We are checking your change.")).toBeVisible();
  await expect(page.getByText("Miramar circle")).toBeVisible();
  await expect(page.getByText("9000000000")).toBeVisible();
  await looksRight(page);
  await linkFor(request, adminAccount.email, "An event is waiting to be checked");
  await old.getByLabel("What to bring").fill("Water");
  await old.getByRole("button", { name: "Save the changes" }).click();
  await expect(old.getByText("Someone else changed this event after you opened it.")).toBeVisible();
  await expect(old.getByLabel("What to bring")).toHaveValue("Water");
  await old.close();

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const volunteer = await context.newPage();
  await start(volunteer, asha);
  expect((await volunteer.goto(`/events/${event}`))!.status()).toBe(200);
  await expect(volunteer.getByText("Miramar circle").first()).toBeVisible();
  await expect(volunteer.getByText("we are checking it. Call the coordinator before you go.")).toBeVisible();
  expect(await volunteer.content()).not.toContain("Caranzalem");
  await looksRight(volunteer);

  const adminContext = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await adminContext.newPage();
  await logInAdmin(admin, adminAccount);
  await admin.goto("/admin");
  await expect(admin.getByRole("listitem").filter({ hasText: title }).getByText("A change to check")).toBeVisible();
  await admin.getByRole("link", { name: title }).click();
  await expect(admin.getByText("You see the new version.")).toBeVisible();
  await expect(admin.getByText("Caranzalem circle")).toBeVisible();
  await expect(admin.getByText("Miramar circle", { exact: true })).toBeVisible();
  await looksRight(admin);
  await admin.getByRole("radio", { name: "Return to the NGO" }).check();
  await admin.getByLabel("Reason").fill("Name the building, please.");
  await admin.getByRole("button", { name: "Return to the NGO" }).click();
  await expect(admin).toHaveURL("/admin");

  await page.goto(`/ngo/events/${event}`);
  await expect(page.getByRole("heading", { name: "We did not accept your change" })).toBeVisible();
  await expect(page.getByText("Name the building, please.")).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: "Change it again" }).click();
  await expect(page.getByLabel("Place", { exact: true })).toHaveValue("Caranzalem circle");
  await page.getByLabel("Place", { exact: true }).fill("Caranzalem circle, Hotel Sea");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText("We are checking your change.")).toBeVisible();
  await admin.goto(`/admin/events/${event}`);
  await admin.getByRole("radio", { name: "Approve" }).check();
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin).toHaveURL("/admin");
  await volunteer.reload();
  await expect(volunteer.getByText("Caranzalem circle, Hotel Sea").first()).toBeVisible();
  await expect(volunteer.getByText("we are checking it")).toHaveCount(0);
  await script("remove", adminAccount.email);
  await context.close();
  await adminContext.close();
});

test("a running event is ended early, and its list is open", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, asha] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const event = await newEvent(ngo, `Clean the beach ${id}`, { hours: -1 });
  await place(event, asha);
  await start(page, ngo);
  await page.goto(`/ngo/events/${event}`);
  await expect(page.getByRole("heading", { name: "End the event early" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel the event" })).toHaveCount(0);
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "End the event now" }).click();
  await expect(page).toHaveURL(`/ngo/events/${event}/attendance?ended=1`);
  await expect(page.getByText(/The event ended on .* We are emailing everyone/)).toBeVisible();
  await looksRight(page);
  await expect(page.getByRole("button", { name: "Came the whole time" })).toBeVisible();
  await page.getByRole("link", { name: "Print a list of names" }).click();
  await expect(page.getByRole("rowheader", { name: "Asha Rao" })).toBeVisible();
  expect(await page.content()).not.toMatch(/9876543210|@example/);
  await looksRight(page);
  await page.goto(`/ngo/events/${event}`);
  await expect(page.getByText("This event is over.")).toBeVisible();
  await expect(page.getByText("Attendance to finish for 1 person, until")).toBeVisible();
});

test("the list of events says what waits for the NGO", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, asha, kabir] = [await signUp(request), await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await sql(`update auth."user" set name = 'Kabir Shah' where email = $1`, [kabir]);
  const event = await newEvent(ngo, `Clean the beach ${id}`, { join_type: "approval" });
  await place(event, asha, "pending");
  await place(event, kabir, "pending");
  await start(page, ngo);
  await page.goto("/ngo/events");
  await looksRight(page);
  await page.getByRole("link", { name: "2 people wait for your answer" }).click();
  await page.getByRole("button", { name: "Accept Asha Rao" }).click();
  await expect(page.getByRole("heading", { name: "Confirmed: 1" })).toBeVisible();
  await page.getByRole("button", { name: "Accept Kabir Shah" }).click();
  await expect(page.getByRole("heading", { name: "Confirmed: 2" })).toBeVisible();
  await page.goto("/ngo/events");
  await expect(page.getByText(`Clean the beach ${id}`)).toBeVisible();
  await expect(page.getByText("for your answer")).toHaveCount(0);
});

test("an NGO copies an event, and an unfinished form stays on the device without phone numbers", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, other] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await verifiedNgo(other, `Lake Trust ${id}`);
  const event = await newEvent(ngo, `Clean the beach ${id}`);
  const foreign = await newEvent(other, `Clean the lake ${id}`);
  await start(page, ngo);
  await page.goto(`/ngo/events/new?copy=${foreign}`);
  await expect(page.getByLabel("Title")).toHaveValue("");
  await page.goto(`/ngo/events/${event}`);
  await page.getByRole("link", { name: "Copy this event" }).click();
  await expect(page.getByLabel("Title")).toHaveValue(`Clean the beach ${id}`);
  await expect(page.getByLabel("Place", { exact: true })).toHaveValue("Miramar circle");
  for (const label of ["Start", "End", "Last time to join (optional)"]) await expect(page.getByLabel(label, { exact: true })).toHaveValue("");

  await page.goto("/ngo/events/new");
  await page.getByLabel("Title").fill("Reading hour online");
  await page.getByRole("radio", { name: "Online" }).check();
  await page.getByLabel("Meeting link").fill("https://meet.example.org/secret");
  await page.locator("summary", { hasText: "Languages (optional)" }).click();
  await page.getByRole("checkbox", { name: "Hindi" }).check();
  await page.getByLabel("Number of volunteers").fill("7");
  await page.getByLabel("Coordinator’s name").fill("Ravi Naik");
  await page.getByLabel("Coordinator’s phone number").fill("9876543210");
  const stored = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
  await expect.poll(stored).toContain("Reading hour online");
  // After the last field, too.
  await page.waitForTimeout(1500);
  expect(await stored()).not.toMatch(/9876543210|Ravi|secret/);
  await page.reload();
  await expect(page.getByText("You did not finish an event on")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("");
  await looksRight(page);
  await page.getByRole("button", { name: "Continue with it" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Reading hour online");
  await expect(page.getByRole("radio", { name: "Online" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Hindi" })).toBeChecked();
  await expect(page.getByLabel("Number of volunteers")).toHaveValue("7");
  for (const label of ["Meeting link", "Coordinator’s name", "Coordinator’s phone number"]) await expect(page.getByLabel(label)).toHaveValue("");

  await page.getByLabel("Cause").selectOption("Education");
  await page.getByLabel("About the event").fill("Children in the village have no library, so we read to them online.");
  await page.getByLabel("What volunteers will do").fill("Read one short story to a group of five children and talk about it.");
  await page.getByLabel("Start", { exact: true }).fill(india(72));
  await page.getByLabel("End", { exact: true }).fill(india(73));
  await page.getByLabel("Meeting link").fill("https://meet.example.org/secret");
  await page.getByLabel("How volunteers get a place").selectOption("instant");
  await page.getByLabel("Coordinator’s name").fill("Ravi Naik");
  await page.getByLabel("Coordinator’s phone number").fill("9876543210");
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByRole("heading", { name: "Reading hour online", level: 1 })).toBeVisible();
  expect(await stored()).not.toContain("vh-draft:");
});
