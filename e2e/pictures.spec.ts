import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { clearLimit, linkFor, logIn, logInAdmin, looksRight, script, signUp, signUpAdmin, sql, verifiedNgo } from "./helpers";

const picture = async (name: string, width: number, height: number, background: string) => ({
  name,
  mimeType: "image/png",
  buffer: await sharp({ create: { width, height, channels: 3, background } }).png().toBuffer(),
});
/** Every picture has really arrived and could be read. Those further down load when someone scrolls there. */
async function loaded(page: Page) {
  const all = page.locator('img[src*="/api/pictures/"]');
  for (const one of await all.all()) await one.scrollIntoViewIfNeeded();
  return all.evaluateAll((found) => found.length > 0 && found.every((one) => (one as HTMLImageElement).complete && (one as HTMLImageElement).naturalWidth > 0));
}

test("an NGO adds its logo, cover and an event picture, an admin checks them, and visitors see them", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const ngo = await signUp(request);
  const name = `Beach Trust ${id}`;
  await verifiedNgo(ngo, name);
  const adminAccount = await signUpAdmin(request);
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, capacity, join_type, minimum_age, languages, status)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), now() + interval '3 days', now() + interval '75 hours', now() + interval '2 days',
       'online', 10, 'instant', 18, '{}', 'draft' from public.ngos n join auth."user" u on u.id = n.owner_id where u.email = $1 returning id, ngo_id`,
    [ngo, `Clean the beach ${id}`],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', 'https://meet.example.org')", [event.id]);

  await logIn(page, ngo);
  await expect(page).toHaveURL("/account");
  await clearLimit("admin-mail:picture");
  await page.goto("/ngo/pictures");
  await looksRight(page);
  const upload = page.getByLabel("Logo (optional)");
  await upload.setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(page.getByText("This is not a JPG, PNG or WebP picture.")).toBeVisible();
  await looksRight(page);
  await upload.setInputFiles(await picture("logo.png", 300, 300, "#0f6b7a"));
  await expect(page.getByText("We are checking it")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove: Logo" }).click();
  await expect(page.getByText("We are checking it")).toHaveCount(0);
  await upload.setInputFiles(await picture("logo.png", 300, 300, "#0f6b7a"));
  await expect(page.getByText("We are checking it")).toHaveCount(1);
  await page.getByLabel("Cover picture (optional)").setInputFiles(await picture("cover.png", 1500, 500, "#c98b5a"));
  await expect(page.getByText("We are checking it")).toHaveCount(2);
  await looksRight(page);
  await linkFor(request, adminAccount.email, "A picture is waiting to be checked");

  await page.goto(`/ngo/events/${event.id}`);
  await page.getByLabel("Event picture (optional)").setInputFiles(await picture("beach.png", 1200, 700, "#5f97b3"));
  await expect(page.getByText("Saved. It goes online with the event")).toBeVisible();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Publish the event" }).click();
  await expect(page.getByText("An admin is reading it")).toBeVisible();

  const waiting = await sql("select id, kind from public.pictures where ngo_id = $1", [event.ngo_id]);
  expect(waiting).toHaveLength(3);
  for (const one of waiting) expect((await request.get(`/api/pictures/${one.id}`)).status()).toBe(404);

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await context.newPage();
  await logInAdmin(admin, adminAccount);
  await admin.goto(`/admin/events/${event.id}`);
  await expect(admin.getByText("It goes online when you approve the event.")).toBeVisible();
  await expect.poll(() => loaded(admin)).toBe(true);
  await looksRight(admin);
  await admin.getByRole("radio", { name: "Approve" }).check();
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin).toHaveURL("/admin");
  const card = (label: string) => admin.getByRole("listitem").filter({ hasText: name }).filter({ hasText: `${label}: waiting` });
  await looksRight(admin);
  await card("Logo").getByRole("button", { name: "Put online: Logo" }).click();
  await expect(card("Logo")).toHaveCount(0);
  await card("Cover picture").getByRole("button", { name: "Refuse: Cover picture" }).click();
  await admin.getByLabel("Reason").fill("There is a phone number in it.");
  await admin.getByRole("button", { name: "Take the picture away" }).click();
  await expect(card("Cover picture")).toHaveCount(0);
  await linkFor(request, ngo, "Your picture was not accepted");
  await page.goto("/ngo/pictures");
  await expect(page.getByText("There is a phone number in it.")).toBeVisible();
  await looksRight(page);

  const visitorContext = await browser.newContext({ viewport: page.viewportSize() });
  const visitor = await visitorContext.newPage();
  const errors: string[] = [];
  visitor.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await visitor.goto(`/events/${event.id}`);
  await expect(visitor.getByRole("heading", { name: "Who runs it" })).toBeVisible();
  await expect.poll(() => loaded(visitor)).toBe(true);
  expect(await visitor.locator('img[src*="/api/pictures/"]').count()).toBe(3);
  const preview = await visitor.locator('meta[property="og:image"]').getAttribute("content");
  const shown = await request.get(new URL(preview!).pathname);
  expect([shown.status(), shown.headers()["content-type"], shown.headers()["cache-control"], shown.headers()["x-content-type-options"]]).toEqual([200, "image/jpeg", "public, max-age=3600", "nosniff"]);
  await looksRight(visitor);
  await visitor.goto(`/ngos/${event.ngo_id}`);
  await expect(visitor.getByRole("heading", { name, level: 1 })).toBeVisible();
  await looksRight(visitor);
  await visitor.goto("/ngos");
  await looksRight(visitor);
  expect(errors).toEqual([]);

  await script("remove", adminAccount.email);
  await context.close();
  await visitorContext.close();
});

test("only a checked NGO on our own pages can send a picture", async ({ page, request }) => {
  const nobody = await signUp(request);
  const file = await picture("a.png", 900, 500, "#5f97b3");
  const send = (query: string, headers = {}) => page.request.post(`/api/pictures?${query}`, { data: file.buffer, headers });
  const own = { Origin: new URL(test.info().project.use.baseURL!).origin };
  expect((await send("kind=logo", { Origin: "https://evil.example" })).status()).toBe(403);
  expect((await send("kind=logo", own)).status()).toBe(401);
  await logIn(page, nobody);
  await expect(page).toHaveURL("/account");
  expect((await send("kind=logo", own)).status()).toBe(400);
  for (const wrong of ["kind=event", "kind=toString", `kind=logo&event=${randomUUID()}`, "kind=event&event=1"]) expect((await send(wrong, own)).status(), wrong).toBe(400);
  await page.goto("/ngo/pictures");
  await expect(page).toHaveURL("/ngo");
});
