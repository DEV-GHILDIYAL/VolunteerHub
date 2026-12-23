import { randomInt } from "node:crypto";
import { defineConfig } from "@playwright/test";

// The admin test runs scripts/admin.mjs, which needs the setup password.
process.loadEnvFile(".env");

// Each worker loads this file, so each gets its own address and they do not share one login limit.
const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

// Runs against an app that is already up: docker compose up -d --wait
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    extraHTTPHeaders: { "cf-connecting-ip": address },
  },
  projects: [
    { name: "mobile", use: { viewport: { width: 360, height: 740 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
});
