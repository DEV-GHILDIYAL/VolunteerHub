import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { linkFor, logIn, logInAdmin, looksRight, password, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

const photo = async (background: string) => ({
  name: `${background.slice(1)}.png`,
  mimeType: "image/png",
  buffer: await sharp({ create: { width: 1200, height: 900, channels: 3, background } }).png().toBuffer(),
});
async function newEvent(ngo: string, title: string, hours: number) {
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s, s + interval '2 hours', s - interval '1 hour', 'online', 10, 'instant', 18, '{}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select now() + $3 * interval '1 hour' as s) t where u.email = $1 returning id, ngo_id`,
    [ngo, title, hours],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [event.id]);
  return event as { id: string; ngo_id: string };
}
const other = (page: Page) => page.context().browser()!.newContext({ viewport: page.viewportSize() });

test("a person changes their name and password, and other devices are logged out", async ({ page, request }) => {
  const email = await signUp(request);
  const phone = await other(page);
  const second = await phone.newPage();
  await logIn(second, email);
  await expect(second).toHaveURL("/account");
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await looksRight(page);
  await page.getByText("Name and email", { exact: true }).click();
  await page.getByLabel("Your name").fill("Meera Iyer");
  await page.getByRole("button", { name: "Save the name" }).click();
  await expect(page.getByText("Your name is saved.")).toBeVisible();
  await page.getByText("Password", { exact: true }).click();
  await page.getByLabel("Your password now").fill("not the password");
  await page.getByLabel("New password").fill("another long password");
  await page.getByRole("button", { name: "Change the password" }).click();
  await expect(page.getByText("That password is not right.")).toBeVisible();
  await page.getByLabel("Your password now").fill(password);
  await page.getByRole("button", { name: "Change the password" }).click();
  await expect(page.getByText("Your password is changed. Every other device is logged out.")).toBeVisible();
  await looksRight(page);
  await linkFor(request, email, "Your password was changed");
  await second.goto("/account");
  await expect(second).toHaveURL(/\/login/);
  await page.goto("/account");
  await expect(page.getByText("Meera Iyer").first()).toBeVisible();
  expect((await page.request.post("/api/auth/change-password", { data: { currentPassword: "another long password", newPassword: password }, headers: { Origin: new URL(page.url()).origin } })).status()).toBe(400);
  await phone.close();
});

test("an NGO asks its own questions, and reads the answers", async ({ page, request }) => {
  const id = randomUUID().slice(0, 8);
  const [ngo, asha] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const event = await newEvent(ngo, `Clean the beach ${id}`, 60);
  // The NGO is trusted here, so its questions are online at once.
  for (let i = 0; i < 3; i++) await sql("update public.events set took_place = true where id = $1", [(await newEvent(ngo, `An older event ${id}`, -300 - i)).id]);
  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(`/ngo/events/${event.id}/edit`);
  await looksRight(page);
  await page.getByText("Skills that help (optional)").first().click();
  await page.getByLabel("Teaching").check();
  await page.getByLabel("Question 1").fill("What is your Aadhaar number?");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText("You cannot ask “What is your Aadhaar number?”.")).toBeVisible();
  await page.getByLabel("Question 1").fill("Which T-shirt size do you wear?");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page).toHaveURL(`/ngo/events/${event.id}?saved=1`);
  await looksRight(page);

  const context = await other(page);
  const volunteer = await context.newPage();
  await logIn(volunteer, asha);
  await expect(volunteer).toHaveURL("/account");
  await volunteer.goto(`/events/${event.id}`);
  await expect(volunteer.getByText("Skills that help")).toBeVisible();
  await looksRight(volunteer);
  await volunteer.getByLabel("Which T-shirt size do you wear?").fill("Medium");
  await volunteer.getByRole("button", { name: "Join this event" }).click();
  await expect(volunteer.getByRole("heading", { name: "You and this event" })).toBeVisible();
  await page.goto(`/ngo/events/${event.id}/volunteers`);
  await expect(page.getByText("Which T-shirt size do you wear? Medium")).toBeVisible();
  await looksRight(page);
  await context.close();
});

test("photos: private for those who came, public after a check, and gone when a parent asks", async ({ page, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const [ngo, asha] = [await signUp(request), await signUp(request)];
  await verifiedNgo(ngo, `Beach Trust ${id}`);
  const adminAccount = await signUpAdmin(request);
  const event = await newEvent(ngo, `Clean the beach ${id}`, -5);
  await sql(`insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'attended', now() from auth."user" where email = $2`, [event.id, asha]);
  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await page.goto(`/ngo/events/${event.id}`);
  await page.getByRole("link", { name: "Photos" }).click();
  await page.getByLabel("Add photos").setInputFiles([await photo("#5f97b3"), await photo("#c98b5a")]);
  await expect(page.getByText("Private", { exact: true })).toHaveCount(2);
  await page.getByLabel("Add photos").setInputFiles([{ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") }]);
  await expect(page.getByText("“notes.pdf” was not added. This is not a JPG")).toBeVisible();
  await looksRight(page);
  await page.getByRole("button", { name: "Ask to make public: photo 1" }).click();
  await expect(page.getByText("Waiting for our check")).toBeVisible();

  const visitors = await other(page);
  const visitor = await visitors.newPage();
  await visitor.goto(`/events/${event.id}`);
  await expect(visitor.getByRole("heading", { name: "Photos" })).toHaveCount(0);
  await expect(visitor.getByText("Were you there?")).toBeVisible();
  for (const { id: one } of await sql("select id from public.photos where event_id = $1", [event.id])) expect((await request.get(`/api/photos/${one}`)).status()).toBe(404);
  const friends = await other(page);
  const friend = await friends.newPage();
  await logIn(friend, asha);
  await expect(friend).toHaveURL("/account");
  await friend.goto(`/events/${event.id}`);
  await expect(friend.getByText("You see them because you were there.")).toBeVisible();
  await expect(friend.getByRole("img", { name: /Photo \d of/ })).toHaveCount(2);
  await looksRight(friend);

  const admins = await other(page);
  const admin = await admins.newPage();
  await logInAdmin(admin, adminAccount);
  await admin.goto("/admin");
  await looksRight(admin);
  const card = admin.getByRole("listitem").filter({ hasText: `Clean the beach ${id}` });
  await card.getByRole("button", { name: "Make it public" }).click();
  await expect(card).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole("img", { name: /Photo \d of/ })).toHaveCount(1);
  await looksRight(visitor);
  await visitor.goto(`/ngos/${event.ngo_id}`);
  await expect(visitor.getByRole("heading", { name: "From past events" })).toBeVisible();

  // Someone without an account.
  await visitor.goto(`/events/${event.id}`);
  await visitor.getByRole("link", { name: "Ask to remove: photo 1" }).click();
  await expect(visitor.getByText("We take the photo off the site as soon as you send this, unless")).toBeVisible();
  await looksRight(visitor);
  await visitor.getByLabel("Your email (optional)").fill("mother@example.test");
  await visitor.getByRole("button", { name: "Take the photo away" }).click();
  await expect(visitor.getByText("The photo is off the site already.")).toBeVisible();
  await expect(visitor.getByRole("img", { name: "The photo" })).toHaveCount(0);
  await looksRight(visitor);
  await visitor.goto(`/events/${event.id}`);
  await expect(visitor.getByRole("heading", { name: "Photos" })).toHaveCount(0);
  await admin.goto("/admin");
  await expect(card.getByText("Someone asked us to remove it")).toBeVisible();
  await card.getByRole("button", { name: "Delete it" }).click();
  await admin.getByLabel("Reason").fill("The mother asked.");
  await admin.getByRole("button", { name: "Delete the photo" }).click();
  await expect(card).toHaveCount(0);
  await admin.goto("/admin/reports");
  await expect(admin.getByText("someone without an account (mother@example.test)").first()).toBeVisible();
  await looksRight(admin);
  await script("remove", adminAccount.email);
  await Promise.all([visitors.close(), friends.close(), admins.close()]);
});
