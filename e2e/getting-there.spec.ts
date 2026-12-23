import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { logIn, looksRight, password, script, signUp, signUpAdmin, sql, totp, verifiedNgo } from "./helpers";

type Options = { title?: string; hours?: number; city?: string; mode?: "in_person" | "online" };

async function publishedEvent(ngoEmail: string, { title = "Clean the long beach", hours = 72, city = "Panaji", mode = "in_person" }: Options = {}) {
  const inPerson = mode === "in_person";
  const [event] = await sql(
    `insert into public.events (ngo_id, title, cause, description, work, starts_at, ends_at, closes_at, mode, venue, city, state, pin,
       capacity, join_type, minimum_age, risks, first_aid, women_facilities, languages, status, approved_at, published_at)
     select n.id, $2, 'Environment', repeat('Plastic on the beach. ', 5), repeat('Pick up plastic. ', 5), s, s + interval '3 hours', s - interval '2 hours',
       $4, $5, $6, $7, $8, 10, 'instant', 18, $9, $9, $9, '{Hindi}', 'published', now(), now()
     from public.ngos n join auth."user" u on u.id = n.owner_id, (select date_trunc('minute', now()) + $3 * interval '1 hour' as s) t where u.email = $1 returning id`,
    [ngoEmail, title, hours, mode, ...(inPerson ? ["Miramar circle", city, "Goa", "403001", "Given"] : [null, null, null, null, null])],
  );
  await sql("insert into public.event_private values ($1, 'Ravi Naik', '+919876543210', $2)", [event.id, inPerson ? null : "https://meet.example.org"]);
  return event.id as string;
}

async function ngoWithEvent(request: APIRequestContext, options?: Options) {
  const email = await signUp(request);
  const name = `Beach Trust ${randomUUID().slice(0, 8)}`;
  await verifiedNgo(email, name);
  return { email, name, eventId: await publishedEvent(email, options) };
}

async function fillLogin(page: Page, email: string) {
  await expect(page.getByText("Then you come back to the page you wanted.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("after a login you are on the page you wanted", async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, eventId } = await ngoWithEvent(request);
  for (const path of [`/ngo/events/${eventId}/attendance`, "/my-hours", `/ngo/events/${eventId}/volunteers`]) {
    await page.context().clearCookies();
    await page.goto(path);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    await fillLogin(page, email);
    await expect(page).toHaveURL(path);
  }
  // A visitor cannot choose the page with a header of their own.
  await page.context().clearCookies();
  const answer = await request.get("/my-hours", { headers: { "x-path": "/admin" }, maxRedirects: 0 });
  expect(answer.headers().location).toBe("/login?next=%2Fmy-hours");

  const admin = await signUpAdmin(request);
  await page.goto(`/admin/events/${eventId}`);
  await fillLogin(page, admin.email);
  await page.getByLabel("6-digit code").fill(totp(admin.key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(`/admin/events/${eventId}`);
  await script("remove", admin.email);
});

test("a report stays on the page when the login has ended", async ({ page, request }) => {
  test.setTimeout(60_000);
  const email = await signUp(request);
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await page.goto("/report");
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByLabel("What happened?").fill("The gate was locked and nobody came.");
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Send the report" }).click();
  await expect(page.getByText("You were logged out, and this is not saved yet.")).toBeVisible();
  await expect(page.getByLabel("What happened?")).toHaveValue("The gate was locked and nobody came.");
  await looksRight(page);

  const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Log in in a new tab" }).click()]);
  await tab.getByLabel("Email").fill(email);
  await tab.getByLabel("Password", { exact: true }).fill(password);
  await tab.getByRole("button", { name: "Log in" }).click();
  await expect(tab).toHaveURL("/account");
  await page.getByRole("button", { name: "Send the report" }).click();
  await expect(page.getByText(/Its number is R-[0-9A-F]{8}/)).toBeVisible();
});

test("a search shows its first result on the first screen of a phone, and never an empty page", async ({ page, request }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const id = randomUUID().slice(0, 8);
  const { email } = await ngoWithEvent(request, { title: `Clean the long beach ${id}`, city: `Pune ${id}` });
  // The soonest one, so that it is among the first four.
  await publishedEvent(email, { title: `Read stories ${id}`, hours: 0.02, mode: "online" });

  await page.goto("/events");
  await page.getByLabel("City or town").fill(`pune ${id}`);
  await page.getByRole("button", { name: "Show events" }).click();
  await expect(page.getByRole("heading", { name: `1 event in pune ${id}` })).toBeVisible();
  await expect(page.getByRole("link", { name: `Clean the long beach ${id}` })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("From date")).toBeHidden();
  await looksRight(page);

  await page.goto(`/events?city=nowhere-${id}`);
  await expect(page.getByRole("heading", { name: `No events in nowhere-${id} right now.` })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Online, from anywhere" })).toBeVisible();
  await expect(page.getByRole("link", { name: `Read stories ${id}` })).toBeVisible();
  await looksRight(page);

  await page.goto(`/events?city=nowhere-${id}&mode=in_person&cause=Health&from=2027-01-01`);
  await expect(page.getByRole("heading", { name: "Online, from anywhere" })).toHaveCount(0);
  await expect(page.getByLabel("From date")).toHaveValue("2027-01-01");
  await looksRight(page);
  await page.goto(`/events?city=${"x".repeat(60)}`);
  await looksRight(page);
  await page.goto("/events?page=99");
  await expect(page.getByRole("heading", { name: "There are no more events" })).toBeVisible();
  await looksRight(page);
});

test("an event can be shared, with a picture and its facts", async ({ page, request, context }) => {
  const title = `Clean the long beach & park ${randomUUID().slice(0, 8)}`;
  const { eventId, name } = await ngoWithEvent(request, { title });
  await page.goto(`/events/${eventId}`);
  const address = `${test.info().project.use.baseURL}/events/${eventId}`;
  const meta = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute("content");
  expect(await meta("og:title")).toBe(title);
  expect(await meta("og:url")).toBe(address);
  expect(await meta("og:description")).toMatch(new RegExp(`^\\w{3} \\d{1,2} \\w{3,4}, .+ to .+, Panaji\\. By ${name}\\.$`));
  const picture = await request.get((await meta("og:image"))!);
  expect([picture.status(), picture.headers()["content-type"]]).toEqual([200, "image/png"]);
  expect((await picture.body()).length).toBeLessThan(300 * 1024);

  const share = page.locator("#share");
  const text = new URL((await share.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!).searchParams.get("text");
  expect(text).toContain(title);
  expect(text).toContain("Panaji");
  expect(text).toContain(address);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await share.getByRole("button", { name: "Copy link" }).click();
  await expect(share.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  // Without the clipboard, the address is there to copy by hand.
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await share.getByRole("button", { name: "Copy link" }).click();
  await expect(share.getByText(`Copy this address: ${address}`)).toBeVisible();
  await looksRight(page);
});

test("an NGO page says what we checked and how many events there were", async ({ page, request }) => {
  const { email, eventId } = await ngoWithEvent(request);
  await page.goto(`/events/${eventId}`);
  await page.getByRole("link", { name: /^Beach Trust/ }).click();
  await expect(page.getByText("No past events on VolunteerHub yet.")).toBeVisible();
  for (const hours of [-30, -80]) await publishedEvent(email, { hours });
  await page.reload();
  await expect(page.getByText("Events on VolunteerHub: 2 past, 1 coming.")).toBeVisible();
  await expect(page.getByText("This check is valid until")).toBeVisible();
  await expect(page.getByText("it confirmed the person who posts here")).toBeVisible();
  await expect(page.getByText("Darpan ID, given by the NGO")).toBeVisible();
  expect(await page.content()).not.toMatch(/9876500000|9876543210|Secret address|Ravi Naik|government/i);
  expect(await page.content()).not.toContain(email);
  await looksRight(page);
});

test("a certificate has a QR code, prints on one sheet and keeps the name out of previews", async ({ page, request }) => {
  const volunteer = await signUp(request);
  // The longest name and title that we take.
  const [name, title] = ["Venkatanarasimharajuvaripeta ".repeat(3).slice(0, 80).trim(), "Clean the long beach and the park ".repeat(3).slice(0, 100).trim()];
  await sql(`update auth."user" set name = $2 where email = $1`, [volunteer, name]);
  const { eventId } = await ngoWithEvent(request, { title, hours: -30 });
  const [{ code }] = await sql(
    `with a as (insert into public.applications (event_id, user_id, status, confirmed_at) select $1, id, 'attended', now() from auth."user" where email = $2 returning id, user_id),
       l as (insert into public.reward_ledger (user_id, application_id, minutes, reason, day, actor_id) select user_id, id, 135, 'attended', current_date, 'test' from a)
     insert into public.certificates (user_id, application_id) select user_id, id from a returning code`,
    [eventId, volunteer],
  );
  await page.goto(`/certificates/${code}`);
  await expect(page.getByText("Valid. We checked it just now.")).toBeVisible();
  expect(await page.locator("head").innerHTML()).not.toContain("Venkat");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /^Certificate/);
  await looksRight(page);

  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 1122, height: 790 });
  const inside = await page.evaluate(() => {
    const sheet = document.querySelector(".certificate")!;
    const edge = sheet.getBoundingClientRect();
    return [...sheet.querySelectorAll('[role="img"], h1, p, dd')].every((part) => {
      const box = part.getBoundingClientRect();
      return box.top >= edge.top && box.bottom <= edge.bottom && box.left >= edge.left && box.right <= edge.right;
    });
  });
  expect(inside).toBe(true);
  await expect(page.getByRole("img", { name: "QR code to check this certificate" })).toBeVisible();
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
});

test("the menu stays above the page for people who use large text", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { email, eventId } = await ngoWithEvent(request);
  const look = async () => {
    for (const path of ["/", "/events", `/events/${eventId}`, "/report"]) {
      await page.goto(path);
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "150%"));
      const at = await page.evaluate(() => ({
        menu: document.querySelector("header")!.getBoundingClientRect().bottom,
        links: Math.max(...[...document.querySelectorAll("header a")].map((link) => link.getBoundingClientRect().bottom)),
        title: document.querySelector("h1")!.getBoundingClientRect().top,
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      expect(at.links, path).toBeLessThanOrEqual(at.menu);
      expect(at.menu, path).toBeLessThanOrEqual(at.title);
      expect(at.wide, path).toBe(0);
    }
  };
  await look();
  await logIn(page, email);
  await expect(page).toHaveURL("/account");
  await look();
});
