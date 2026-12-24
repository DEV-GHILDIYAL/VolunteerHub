import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { clearLimit, india, linkFor, logIn, logInAdmin, looksRight, script, signUp, signUpAdmin, verifiedNgo } from "./helpers";

async function fillEvent(page: Page, title: string, city: string) {
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Cause").selectOption("Environment");
  await page.getByLabel("About the event").fill("The beach fills with plastic after every weekend, and turtles nest here.");
  await page.getByLabel("What volunteers will do").fill("Pick up plastic along two kilometres of sand and sort it into bags.");
  await page.getByLabel("Start", { exact: true }).fill(india(72));
  await page.getByLabel("End", { exact: true }).fill(india(75));
  await page.getByLabel("Place", { exact: true }).fill("Miramar circle");
  await page.getByLabel("City or town").fill(city);
  await page.getByLabel("State").selectOption("Goa");
  await page.getByLabel("PIN code").fill("403001");
  await page.getByLabel("Risks").fill("Sun and sharp waste");
  await page.getByRole("textbox", { name: "First aid" }).fill("Ravi has the kit");
  await page.getByLabel("Facilities for women").fill("Public toilet at the circle");
  await page.getByLabel("Number of volunteers").fill("30");
  await page.getByLabel("How volunteers get a place").selectOption("instant");
  await page.locator("summary", { hasText: "Languages (optional)" }).click();
  await page.getByRole("checkbox", { name: "Hindi" }).check();
  await page.getByLabel("Coordinator’s name").fill("Ravi Naik");
  await page.getByLabel("Coordinator’s phone number").fill("+91 98765 43210");
}

test("an NGO creates an event, an admin approves it, and visitors find it until it is cancelled", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const id = randomUUID().slice(0, 8);
  const [ngoName, title, city] = [`Beach Trust ${id}`, `Clean Miramar beach ${id}`, `Panaji ${id}`];
  const email = await signUp(request);
  await verifiedNgo(email, ngoName);
  const adminAccount = await signUpAdmin(request);
  const visitorContext = await browser.newContext({ viewport: page.viewportSize() });
  const visitor = await visitorContext.newPage();
  const adminContext = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await adminContext.newPage();

  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await page.goto("/ngo");
  await page.getByRole("link", { name: "Your events" }).click();
  await expect(page.getByRole("heading", { name: "Your events" })).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: "Create an event" }).click();
  await expect(page).toHaveURL("/ngo/events/new");
  await looksRight(page);
  await fillEvent(page, title, city);
  await page.getByLabel("End", { exact: true }).fill(india(71));
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByText("End must be after the start.")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByLabel("End", { exact: true }).fill(india(75));
  await page.getByRole("button", { name: "Save and preview" }).click();

  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await looksRight(page);
  const eventId = new URL(page.url()).pathname.split("/").at(-1)!;
  expect((await visitor.goto(`/events/${eventId}`))!.status()).toBe(404);
  await page.getByRole("checkbox").check();
  await clearLimit("admin-mail:event");
  await page.getByRole("button", { name: "Publish the event" }).click();
  await expect(page.getByText("Being checked")).toBeVisible();
  await linkFor(request, adminAccount.email, "An event is waiting to be checked");
  expect((await visitor.goto(`/events/${eventId}`))!.status()).toBe(404);
  expect((await page.goto(`/admin/events/${eventId}`))!.status()).toBe(404);

  await logInAdmin(admin, adminAccount);
  await admin.goto("/admin");
  await looksRight(admin);
  await admin.getByRole("link", { name: title }).click();
  await expect(admin.getByText("+919876543210")).toBeVisible();
  await admin.getByRole("radio", { name: "Approve" }).check();
  await looksRight(admin);
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin).toHaveURL("/admin");
  await linkFor(request, email, "Your event is published");

  await visitor.goto("/events");
  await looksRight(visitor);
  await visitor.getByLabel("City or town").fill(city.toLowerCase());
  await visitor.getByText("More filters").click();
  await visitor.getByLabel("Cause").selectOption("Environment");
  await visitor.getByRole("button", { name: "Show events" }).click();
  await expect(visitor.getByRole("main").getByRole("listitem")).toHaveCount(1);
  await visitor.getByRole("link", { name: title }).click();
  await expect(visitor.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  // After a click the title can arrive a moment later than the page.
  await expect(visitor).toHaveTitle(/./);
  await looksRight(visitor);
  expect(await visitor.content()).not.toMatch(/9876543210|Ravi Naik|9876500000|Secret address/);
  await visitor.getByRole("link", { name: ngoName }).click();
  await expect(visitor.getByRole("heading", { name: ngoName, level: 1 })).toBeVisible();
  await expect(visitor.getByRole("link", { name: title })).toBeVisible();
  await looksRight(visitor);
  expect(await visitor.content()).not.toMatch(/9876500000|Secret address/);

  await page.goto(`/ngo/events/${eventId}/edit`);
  await expect(page.getByLabel("City or town")).toHaveValue(city);
  await looksRight(page);
  await page.goto(`/ngo/events/${eventId}`);
  await page.getByLabel("Why is it cancelled?").fill("Heavy rain is expected.");
  await page.getByRole("button", { name: "Cancel the event" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await visitor.goto(`/events/${eventId}`);
  await expect(visitor.getByRole("heading", { name: "This event is cancelled" })).toBeVisible();
  await expect(visitor.getByText("Heavy rain is expected.")).toHaveCount(0);
  await looksRight(visitor);
  await visitor.goto(`/events?city=${encodeURIComponent(city)}`);
  await expect(visitor.getByText("No events match")).toBeVisible();

  await script("remove", adminAccount.email);
  await visitorContext.close();
  await adminContext.close();
});

test("another NGO cannot open or change an event, and a draft can be deleted", async ({ page, browser, request }) => {
  test.setTimeout(90_000);
  const [email, other] = [await signUp(request), await signUp(request)];
  await verifiedNgo(email, `Beach Trust ${randomUUID()}`);
  await verifiedNgo(other, `Beach Trust ${randomUUID()}`);
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await page.goto("/ngo/events/new");
  await fillEvent(page, "Online reading hour", "Panaji");
  await page.getByRole("radio", { name: "Online" }).check();
  await page.getByLabel("Meeting link").fill("https://meet.example.org/secret");
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByRole("heading", { name: "Online reading hour", level: 1 })).toBeVisible();
  const path = new URL(page.url()).pathname;

  const context = await browser.newContext();
  const stranger = await context.newPage();
  await logIn(stranger, other);
  await expect(stranger).toHaveURL("/account");
  expect((await stranger.goto(path))!.status()).toBe(404);
  expect((await stranger.goto(`${path}/edit`))!.status()).toBe(404);
  await context.close();

  await page.getByRole("button", { name: "Delete this event" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page).toHaveURL("/ngo/events");
  await expect(page.getByText("There are none yet.")).toBeVisible();
});
