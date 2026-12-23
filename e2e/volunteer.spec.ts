import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { india, linkFor, logIn, looksRight, signUp, sql, verifiedNgo } from "./helpers";

/** Creating an event has its own test. */
async function publishedEvent(ngoEmail: string, title: string, city: string, capacity: number, joinType: string) {
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state, pin,
       capacity, join_type, minimum_age, risks, first_aid, women_facilities, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), $3::timestamptz, $3::timestamptz + interval '3 hours',
       $3::timestamptz - interval '2 hours', 'in_person', 'Miramar circle & market #4', $4, 'Goa', '403001', $5, $6, 18, 'Sun', 'Ravi has the kit', 'Public toilet',
       '{Hindi}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id where u.email = $1 returning id`,
    [ngoEmail, title, `${india(72)}:00+05:30`, city, capacity, joinType],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', null)", [event.id]);
  return event.id as string;
}

async function join(page: Page, button: string) {
  await page.getByLabel("Your phone number").fill("98765 00000");
  await page.getByLabel("Emergency contact’s name").fill("Meena Rao");
  await page.getByLabel("Emergency contact’s phone number").fill("98765 00001");
  await page.getByRole("button", { name: button }).click();
}

test("volunteers join, wait in line and move up when someone leaves", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const [title, city] = [`Clean the beach ${id}`, `Panaji ${id}`];
  const [ngo, first, second] = [await signUp(request), await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const eventId = await publishedEvent(ngo, title, city, 1, "instant");
  const secondContext = await browser.newContext({ viewport: page.viewportSize() });
  const other = await secondContext.newPage();

  await page.goto(`/events/${eventId}`);
  await expect(page.getByRole("heading", { name: "1 place left" })).toBeVisible();
  const map = await page.getByRole("link", { name: "Find it in Google Maps" }).getAttribute("href");
  expect(new URL(map!).searchParams.get("query")).toBe(`Miramar circle & market #4, ${city}, Goa 403001`);
  await looksRight(page);
  await page.getByRole("link", { name: "Log in to join" }).click();
  await page.getByLabel("Email").fill(first);
  await page.getByLabel("Password", { exact: true }).fill("a long enough password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(`/events/${eventId}`);
  await looksRight(page);
  await join(page, "Join this event");
  await expect(page.getByText("Your place is confirmed")).toBeVisible();
  await expect(page.getByRole("link", { name: "+919876543210" })).toBeVisible();
  await looksRight(page);
  expect(await linkFor(request, first, "Your place is confirmed")).toContain(`/events/${eventId}`);

  await logIn(other, second);
  await expect(other).toHaveURL("/account");
  await other.goto(`/events/${eventId}`);
  await join(other, "Join the waiting list");
  await expect(other.getByText("On the waiting list, number 1")).toBeVisible();
  expect(await other.content()).not.toMatch(/9876543210|Ravi Naik/);
  await looksRight(other);

  await page.goto("/my-events");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: title }).click();
  await page.getByRole("button", { name: "I can’t make it" }).click();
  await page.getByRole("button", { name: "Yes, take me off" }).click();
  await expect(page.getByRole("heading", { name: "Full, waiting list open" })).toBeVisible();
  await expect(page.getByText("You left this event.")).toBeVisible();

  await linkFor(request, second, "You have a place now");
  await other.reload();
  await expect(other.getByText("Your place is confirmed")).toBeVisible();

  // An admin hides the event: its page is gone, but the volunteer can still leave.
  await sql("update public.events set status = 'suspended' where id = $1", [eventId]);
  expect((await other.goto(`/events/${eventId}`))!.status()).toBe(404);
  await other.goto("/my-events");
  await expect(other.getByText("On hold, do not go yet")).toBeVisible();
  await looksRight(other);
  await other.getByRole("button", { name: "I can’t make it" }).click();
  await other.getByRole("button", { name: "Yes, take me off" }).click();
  await expect(other.getByText("You left", { exact: true })).toBeVisible();
  await secondContext.close();
});

test("an NGO accepts a volunteer and sees the phone number only then", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const [ngo, volunteer] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const eventId = await publishedEvent(ngo, `Teach on the beach ${id}`, `Panaji ${id}`, 5, "approval");
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const guest = await context.newPage();
  await logIn(guest, volunteer);
  await expect(guest).toHaveURL("/account");
  await guest.goto(`/events/${eventId}`);
  await guest.getByLabel("Support you need").fill("Step-free access");
  await join(guest, "Ask to join");
  await expect(guest.getByText("Waiting for the NGO")).toBeVisible();
  expect((await guest.goto(`/ngo/events/${eventId}/volunteers`))!.status()).toBe(404);

  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(await linkFor(request, ngo, "Someone wants to join your event"));
  await expect(page.getByText("Support needed: Step-free access")).toBeVisible();
  expect(await page.content()).not.toMatch(/9876500000|9876500001/);
  await looksRight(page);
  await page.getByRole("button", { name: "Accept Asha Rao" }).click();
  await expect(page.getByRole("link", { name: "9876500000" })).toBeVisible();
  await looksRight(page);
  await linkFor(request, volunteer, "Your place is confirmed");
  await context.close();
});

test("a person says what they like and gets events picked for them", async ({ page, request }) => {
  test.setTimeout(90_000);
  const id = randomUUID().slice(0, 8);
  const [ngo, volunteer] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await publishedEvent(ngo, `Plant trees here ${id}`, `Panaji ${id}`, 5, "instant");
  await logIn(page, volunteer);
  await expect(page).toHaveURL("/account");
  await page.goto("/events");
  await page.getByRole("link", { name: "Tell us what you like" }).click();
  await expect(page).toHaveURL("/account/volunteer");
  await looksRight(page);
  await page.getByLabel("City or town").fill(`panaji ${id}`);
  await page.getByLabel("State").selectOption("Goa");
  await page.getByRole("checkbox", { name: "Environment" }).check();
  // Online events of other tests would fit just as well.
  await page.getByLabel("In person or online").selectOption("In person");
  // One of the three contacts alone is not lost without a word.
  await page.getByLabel("Your phone number").fill("98765 00000");
  await page.getByRole("button", { name: "Save and see events" }).click();
  await expect(page.getByText("Emergency contact’s name is missing.")).toBeVisible();
  await page.getByLabel("Emergency contact’s name").fill("Meena Rao");
  await page.getByLabel("Emergency contact’s phone number").fill("98765 00001");
  await page.getByRole("button", { name: "Save and see events" }).click();
  await expect(page.getByText(`Matches Environment, in Panaji ${id}`)).toBeVisible();
  await looksRight(page);
  await page.goto("/account/volunteer");
  await expect(page.getByLabel("City or town")).toHaveValue(`panaji ${id}`);
  await expect(page.getByLabel("Your phone number")).toHaveValue("9876500000");
  await expect(page.getByLabel("Emergency contact’s name")).toHaveValue("Meena Rao");
  await looksRight(page);
});
