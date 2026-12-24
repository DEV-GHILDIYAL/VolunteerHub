import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { linkFor, logIn, looksRight, password, signUp, sql, verifiedNgo } from "./helpers";

async function newEvent(ngo: string, title: string, hours: number, people: string[] = []) {
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state, pin, capacity, join_type,
       minimum_age, risks, first_aid, women_facilities, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s, s + interval '2 hours', s - interval '2 hours', 'in_person',
       'Miramar circle', 'Panaji', 'Goa', '403001', 10, 'instant', 18, 'Sun', 'Kit with Ravi', 'Toilet at the circle', '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) + $3 * interval '1 hour' as s) t where u.email = $1 returning id`,
    [ngo, title, hours],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', null)", [event.id]);
  await sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'confirmed', now() from auth."user" where email = any($2)`, [event.id, people]);
  return event.id as string;
}

test("one person on two lists does not hold up the hours of the others", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, other, asha, kabir, meera] = [await signUp(request), await signUp(request), await signUp(request), await signUp(request), await signUp(request)];
  for (const [email, name] of [[asha, "Asha Rao"], [kabir, "Kabir Shah"], [meera, "Meera Iyer"]]) await sql(`update auth."user" set name = $2 where email = $1`, [email, name]);
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await verifiedNgo(other, `Lake Trust ${id}`);
  const elsewhere = await newEvent(other, `Clean the lake ${id}`, -4, [kabir!]);
  await sql(
    `insert into public.attendance (application_id, arrived_at, left_at) select a.id, e.starts_at, e.ends_at + interval '30 minutes'
     from public.applications a join public.events e on e.id = a.event_id where e.id = $1`,
    [elsewhere],
  );
  const event = await newEvent(ngo, `Clean the beach ${id}`, -2.1, [asha!, kabir!, meera!]);
  await logIn(page, ngo);
  await expect(page.getByRole("link", { name: "Attendance to finish for 3 people" })).toBeVisible();
  await looksRight(page);
  await page.goto(`/ngo/events/${event}/attendance`);
  await page.getByRole("button", { name: "All 3 came the whole time" }).click();
  await expect(page.getByText("Another NGO wrote down this person at its own event for a part of this time.")).toBeVisible();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit the list" }).click();
  await expect(page.getByText("You can leave them for later there, and submit the others now.")).toBeVisible();
  await page.getByRole("button", { name: "Leave Kabir Shah for later" }).click();
  await expect(page.getByText("Another NGO wrote down this person")).toHaveCount(0);
  await page.getByRole("button", { name: "Submit the list" }).click();
  await expect(page.getByText("The list is submitted. People who got hours: 2. Nothing recorded for 1: Kabir Shah.")).toBeVisible();
  // A change after that says what is true now.
  await page.getByRole("listitem").filter({ hasText: "Asha Rao" }).getByRole("button", { name: "Did not come" }).click();
  await expect(page.getByText("Changed. Submit the list again to give this. Until then: 2 hours given.")).toBeVisible();
  await looksRight(page);

  // Someone else is faster, and this phone submits in the same moment. Nobody confirms what they have not read.
  await page.reload();
  const card = page.getByRole("listitem").filter({ hasText: "Meera Iyer" });
  await page.getByRole("checkbox").check();
  await sql(
    `update public.attendance set arrived_at = null, left_at = null, absent = true, version = version + 1
     where application_id = (select a.id from public.applications a join auth."user" u on u.id = a.user_id where a.event_id = $1 and u.email = $2)`,
    [event, meera],
  );
  await card.getByLabel("Left").fill("");
  await page.getByRole("button", { name: "Submit the list" }).click();
  await expect(page.getByText("Not submitted. Someone else changed: Meera Iyer.")).toBeVisible();
  await expect(card.getByText("Someone else changed this: did not come.")).toBeVisible();
});

test("a volunteer finds an event by its state, keeps it in the calendar, and hears after leaving", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, asha] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  await newEvent(ngo, `Clean the old beach ${id}`, -30);
  const event = await newEvent(ngo, `Clean the beach ${id}`, 5);
  await page.goto("/events?city=goa");
  await expect(page.getByRole("link", { name: `Clean the beach ${id}` })).toBeVisible();
  await page.goto("/events?city=Panjim");
  await expect(page.getByRole("link", { name: `Clean the beach ${id}` })).toBeVisible();
  await page.goto(`/events/${event}`);
  await expect(page.getByText("To join, you need your phone number and one person")).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: `Beach Trust ${id}` }).click();
  await expect(page.getByRole("heading", { name: "Past events" })).toBeVisible();
  await expect(page.getByText("The NGO gave no website, so there was none to look at.")).toBeVisible();
  await looksRight(page);

  await logIn(page, asha);
  await expect(page).toHaveURL("/account");
  await page.goto(`/events/${event}`);
  await page.getByLabel("Your phone number").fill("98765 0000");
  await page.getByLabel("Emergency contact’s name").fill("Mother");
  await page.getByLabel("Emergency contact’s phone number").fill("98765 00001");
  await page.getByRole("button", { name: "Join this event" }).click();
  await expect(page.getByText("Your phone number is not right. A mobile number has 10 digits")).toBeVisible();
  await page.getByLabel("Your phone number").fill("98765 00000");
  await page.getByRole("button", { name: "Join this event" }).click();
  await expect(page.getByText("The NGO can call you on 9876500000.")).toBeVisible();
  await looksRight(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Add to your calendar" }).click();
  expect((await download).suggestedFilename()).toBe("volunteerhub-event.ics");
  await page.getByRole("button", { name: "I can’t make it" }).click();
  await page.getByRole("button", { name: "Yes, take me off" }).click();
  await expect(page.getByText("You left this event.")).toBeVisible();
  await linkFor(request, asha, `You gave up your place: Clean the beach ${id}`);
});

test("the NGO sees its own event as its own, and a deleted account leaves nothing on the device", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const ngo = await signUp(request);
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const event = await newEvent(ngo, `Clean the beach ${id}`, 72);
  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(`/events/${event}`);
  await expect(page.getByRole("heading", { name: "This is your event" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join this event" })).toHaveCount(0);
  await looksRight(page);
  await page.goto("/ngo/events/new");
  await page.getByLabel("Title").fill("A private note");
  const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("vh-draft:")).length);
  await expect.poll(drafts).toBe(1);
  // People count on a coming event, so the account cannot go before it.
  await sql("update public.events set status = 'cancelled' where id = $1", [event]);
  await page.goto("/account/delete");
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page).toHaveURL("/goodbye");
  expect(await drafts()).toBe(0);
});
