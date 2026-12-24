import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { clearLimit, linkFor, logIn, logInAdmin, looksRight, newEmail, origin, password, script, signUp, signUpAdmin, verifiedNgo } from "./helpers";

const pdf = { name: "certificate.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 test") };

async function fillDetails(page: Page, name: string) {
  await page.goto("/ngo/details");
  await page.getByLabel("Legal name").fill(name);
  await page.getByLabel("Type of NGO").selectOption("Trust");
  await page.getByLabel("Registration number").fill(randomUUID());
  await page.getByLabel("State where it is registered").selectOption("Goa");
  await page.getByLabel("Registration date").fill("2010-01-01");
  await page.getByLabel("Office address").fill("12 Beach Road\nPanaji");
  await page.getByRole("checkbox", { name: "Environment" }).check();
  await page.getByLabel("What does the NGO do?").fill("Cleans beaches every month.");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL("/ngo/contact");
}

test("an NGO applies, an admin asks for a change and then approves it", async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const name = `Beach Trust ${randomUUID()}`;
  const email = await signUp(request);

  const adminAccount = await signUpAdmin(request);

  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await page.getByRole("link", { name: "Register your NGO" }).click();
  await expect(page.getByRole("heading", { name: "Register your NGO" })).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: "Start the application" }).click();
  await expect(page).toHaveURL("/ngo/details");
  await looksRight(page);
  await fillDetails(page, name);

  await looksRight(page);
  await page.getByLabel("Your role in the NGO").fill("Trustee");
  await page.getByLabel("Your phone number").fill("+91 98765 43210");
  await page.getByLabel("Their full name").fill("Ravi Naik");
  await page.getByLabel("Their email").fill("ravi@example.test");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL("/ngo/documents");

  await page.getByLabel("Registration certificate").setInputFiles({ ...pdf, buffer: Buffer.from("<script>") });
  await expect(page.getByText("This file is not a PDF, JPG or PNG.")).toBeVisible();
  await page.getByLabel("Registration certificate").setInputFiles({ ...pdf, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.getByText("This file is larger than 5 MB.")).toBeVisible();
  await page.getByLabel("Registration certificate").setInputFiles(pdf);
  await expect(page.getByText("Uploaded")).toHaveCount(1);
  await page.getByLabel("Letter that lets you represent the NGO").setInputFiles(pdf);
  await expect(page.getByText("Uploaded")).toHaveCount(2);
  await looksRight(page);
  await page.getByRole("link", { name: "Continue" }).click();

  await expect(page.getByText("Done")).toHaveCount(3);
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await clearLimit("admin-mail:NGO");
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByText("Being checked")).toBeVisible();
  await linkFor(request, adminAccount.email, "An NGO is waiting to be checked");
  await page.goto("/ngo/details");
  await expect(page).toHaveURL("/ngo");

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await context.newPage();
  await logInAdmin(admin, adminAccount);
  const open = async () => {
    await admin.goto("/admin");
    await looksRight(admin);
    await admin.getByRole("link", { name }).click();
    await expect(admin.getByRole("heading", { name, level: 1 })).toBeVisible();
  };
  await open();
  const [download] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("link", { name: "Download: Registration certificate" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("registration.pdf");
  await admin.getByRole("radio", { name: "Ask for changes" }).check();
  await admin.getByLabel("Reason").fill("The letter has no signature.");
  await looksRight(admin);
  await admin.getByRole("button", { name: "Ask for changes" }).click();
  await expect(admin).toHaveURL("/admin");

  await page.goto(await linkFor(request, email, "Your NGO application needs changes"));
  await expect(page.getByText("The letter has no signature.")).toBeVisible();
  await looksRight(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByText("Being checked")).toBeVisible();

  await open();
  await admin.getByRole("radio", { name: "Approve" }).check();
  for (const box of await admin.getByRole("checkbox").all()) await box.check();
  await admin.getByLabel("Private notes").fill("Found on Darpan. Called the office.");
  await looksRight(admin);
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin).toHaveURL("/admin");
  await linkFor(request, email, "Your NGO is verified");
  await page.goto("/ngo");
  await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  await expect(page.getByText(/Approval lasts until/)).toBeVisible();
  await expect(page.getByText("Darpan")).toHaveCount(0);
  await looksRight(page);
  await script("remove", adminAccount.email);
  await context.close();
});

test("a visitor reads what an NGO needs, signs up and goes on from there", async ({ page, request }) => {
  const email = newEmail();
  await page.goto("/");
  await page.getByRole("link", { name: "Register your NGO" }).click();
  await expect(page).toHaveURL("/ngo");
  await expect(page.getByText("signed by a different office bearer")).toBeVisible();
  await expect(page.getByText("PDF, JPG or PNG, up to 5 MB each")).toBeVisible();
  await looksRight(page);
  await page.getByRole("link", { name: "Create an account and start" }).click();
  await expect(page.getByText("After that you continue with your NGO.")).toBeVisible();
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Date of birth").fill("1995-04-12");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();
  await page.goto(await linkFor(request, email, "Confirm your email"));
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Confirm and log in" }).click();
  await expect(page).toHaveURL("/ngo");
  await expect(page.getByRole("link", { name: "Start the application" })).toBeVisible();
});

test("someone who runs an NGO finds it in the menu and on their account", async ({ page, request }) => {
  const email = await signUp(request);
  await verifiedNgo(email, "Beach Trust Menu");
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await expect(page.getByText("Beach Trust Menu").first()).toBeVisible();
  await looksRight(page);
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Safety" })).toHaveCount(0);
  await menu.getByRole("link", { name: "Your NGO" }).click();
  await expect(page).toHaveURL("/ngo/events");
  await page.goto("/ngo");
  await expect(page.getByText("volunteers are told not to go")).toBeVisible();
});

test("a stranger cannot open a file, and uploads need a login from our own site", async ({ page, request, playwright }) => {
  await logIn(page, await signUp(request));
  await expect(page).toHaveURL("/account");
  await fillDetails(page, "Private Trust");
  const headers = { Origin: origin() };
  const send = (path: string, options: object = {}) => page.request.post(path, { data: pdf.buffer, headers, ...options });
  expect((await send("/api/documents?kind=registration")).status()).toBe(200);
  expect((await send("/api/documents?kind=registration", { headers: { Origin: "https://evil.example" } })).status()).toBe(403);
  expect((await send("/api/documents?kind=constructor")).status()).toBe(400);
  expect((await send("/api/documents?kind=pan", { data: Buffer.alloc(5 * 1024 * 1024 + 1) })).status()).toBe(413);

  await page.goto("/ngo/documents");
  const file = (await page.getByRole("link", { name: "Download: Registration certificate" }).getAttribute("href"))!;
  const mine = await page.request.get(file);
  expect(mine.status()).toBe(200);
  expect(mine.headers()).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": 'attachment; filename="registration.pdf"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });

  const nobody = await playwright.request.newContext({ baseURL: origin() });
  expect((await nobody.get(file)).status()).toBe(404);
  expect((await nobody.post("/api/documents?kind=pan", { data: pdf.buffer, headers })).status()).toBe(401);
  await nobody.dispose();
  const stranger = await signUp(request);
  await request.post("/api/auth/sign-in/email", { data: { email: stranger, password } });
  expect((await request.get(file)).status()).toBe(404);
  expect((await page.request.get("/api/documents/not-an-id")).status()).toBe(404);

  await page.getByRole("button", { name: "Remove: Registration certificate" }).click();
  await expect(page.getByRole("link", { name: "Download: Registration certificate" })).toHaveCount(0);
  expect((await page.request.get(file)).status()).toBe(404);
});
