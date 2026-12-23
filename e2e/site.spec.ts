import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const path of ["/", "/events", "/events?cause=Health&city=x&mode=online&from=2027-01-01&page=2", "/no-such-page", "/sign-up", "/login", "/login?reset=1", "/confirm-email?token=x", "/forgot-password", "/reset-password?token=x", "/terms", "/privacy", "/certificates", "/certificates?code=x", "/report", "/goodbye", "/ngo", "/login?next=/ngo", "/sign-up?next=/ngo"]) {
  test(`${path} is accessible, fits the screen and has no script errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("404")) errors.push(message.text());
    });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("the home page shows the next events, or no empty section", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#events");
  if (!(await section.count())) return;
  await expect(section.getByRole("heading", { name: "Coming up" })).toBeVisible();
  const cards = section.getByRole("listitem");
  expect(await cards.count()).toBeLessThanOrEqual(3);
  await section.getByRole("link", { name: "See all events" }).click();
  await expect(page).toHaveURL("/events");
});

test("header links lead to their sections", async ({ page }) => {
  await page.goto("/no-such-page");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Safety" }).click();
  await expect(page).toHaveURL(/\/#safety$/);
  await expect(page.locator("#safety")).toBeInViewport();
});

test("security headers are set and the nonce changes", async ({ request }) => {
  const [first, second] = [await request.get("/"), await request.get("/")];
  const csp = first.headers()["content-security-policy"];
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("unsafe");
  expect((await request.get("/icon.svgx")).headers()["content-security-policy"]).toContain("nonce-");
  expect(csp).not.toBe(second.headers()["content-security-policy"]);
  expect(first.headers()["x-content-type-options"]).toBe("nosniff");
  expect(first.headers()["x-powered-by"]).toBeUndefined();
});

test("health check reaches the database", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(await response.json()).toEqual({ status: "ok" });
});

test("the milestones line up in each row", async ({ page, viewport }) => {
  await page.goto("/");
  const tops = await page
    .getByText(/^\d+ hours$/)
    .evaluateAll((labels) => labels.map((label) => Math.round(label.getBoundingClientRect().top)));
  expect(tops).toHaveLength(4);
  // Four in a row on a computer, two on a phone.
  expect(new Set(tops).size).toBe(viewport!.width < 1024 ? 2 : 1);
});
