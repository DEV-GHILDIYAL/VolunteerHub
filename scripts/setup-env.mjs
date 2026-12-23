// Creates .env with random local passwords, or adds the values an older .env is
// missing. Never changes a value that is already there.
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

let text = "";
try {
  text = readFileSync(".env", "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const env = parseEnv(text);
const added = [];
const set = (name, value) => {
  if (env[name]) return;
  env[name] = value;
  added.push(name);
};
const secret = () => randomBytes(24).toString("hex");
const url = (role, password) => `postgres://volunteerhub_${role}:${password}@127.0.0.1:5433/volunteerhub`;

set("DB_OWNER_PASSWORD", secret());
set("DB_APP_PASSWORD", secret());
set("DB_AUTH_PASSWORD", secret());
set("DATABASE_URL", url("app", env.DB_APP_PASSWORD));
set("AUTH_DATABASE_URL", url("auth", env.DB_AUTH_PASSWORD));
set("MIGRATION_DATABASE_URL", url("owner", env.DB_OWNER_PASSWORD));
set("APP_DATABASE_PASSWORD", env.DB_APP_PASSWORD);
set("AUTH_DATABASE_PASSWORD", env.DB_AUTH_PASSWORD);
set("AUTH_SECRET", randomBytes(32).toString("hex"));
set("SITE_URL", "http://localhost:3000");
set("SMTP_URL", "smtp://127.0.0.1:1025");
set("MAIL_FROM", '"VolunteerHub <no-reply@volunteerhub.localhost>"');

if (added.length) {
  const lines = added.map((name) => `${name}=${env[name]}\n`).join("");
  appendFileSync(".env", (text && !text.endsWith("\n") ? "\n" : "") + lines, { mode: 0o600 });
}
console.log(added.length ? `.env: added ${added.join(", ")}` : ".env already has everything");
