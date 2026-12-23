// Applies db/migrations/*.sql in order, once each. Connects as the superuser to
// set up roles, but runs the files as volunteerhub_schema, which has no special
// powers, so nothing the app can call ever runs as a superuser.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const { MIGRATION_DATABASE_URL, APP_DATABASE_PASSWORD, AUTH_DATABASE_PASSWORD } = process.env;
if (!MIGRATION_DATABASE_URL || !APP_DATABASE_PASSWORD || !AUTH_DATABASE_PASSWORD) {
  throw new Error("MIGRATION_DATABASE_URL, APP_DATABASE_PASSWORD and AUTH_DATABASE_PASSWORD are required");
}

const dir = new URL("../db/migrations/", import.meta.url);
const client = new pg.Client({ connectionString: MIGRATION_DATABASE_URL });
await client.connect();
try {
  // One migration run at a time; released when the connection closes.
  await client.query("select pg_advisory_lock(727001)");

  for (const name of ["volunteerhub_app", "volunteerhub_auth", "volunteerhub_schema"]) {
    const role = await client.query("select 1 from pg_roles where rolname = $1", [name]);
    if (role.rowCount === 0) await client.query(`create role ${name}`);
  }
  await client.query("alter role volunteerhub_schema nologin nosuperuser nocreatedb nocreaterole nobypassrls");
  await client.query("alter schema public owner to volunteerhub_schema");
  await client.query("create schema if not exists auth authorization volunteerhub_schema");
  for (const [name, password] of [
    ["volunteerhub_app", APP_DATABASE_PASSWORD],
    ["volunteerhub_auth", AUTH_DATABASE_PASSWORD],
  ]) {
    await client.query(
      `alter role ${name} login nosuperuser nocreatedb nocreaterole nobypassrls password ${client.escapeLiteral(password)}`,
    );
    // A stuck query must not hold one of the app's few connections for ever.
    await client.query(`alter role ${name} set statement_timeout = '10s'`);
    await client.query(`alter role ${name} set idle_in_transaction_session_timeout = '15s'`);
  }
  // The login library uses table names without a schema.
  await client.query("alter role volunteerhub_auth set search_path = auth");

  await client.query("create schema if not exists migrations");
  await client.query(
    "create table if not exists migrations.applied (name text primary key, checksum text not null, applied_at timestamptz not null default now())",
  );
  const applied = new Map(
    (await client.query("select name, checksum from migrations.applied")).rows.map((r) => [r.name, r.checksum]),
  );

  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = (await readFile(new URL(name, dir), "utf8")).replace(/\r\n/g, "\n");
    const checksum = createHash("sha256").update(sql).digest("hex");
    if (applied.has(name)) {
      if (applied.get(name) !== checksum) throw new Error(`${name} was changed after it was applied. Add a new migration instead.`);
      continue;
    }
    await client.query("begin");
    try {
      await client.query("set local role volunteerhub_schema");
      await client.query(sql);
      await client.query("reset role");
      await client.query("insert into migrations.applied (name, checksum) values ($1, $2)", [name, checksum]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
    console.log(`applied ${name}`);
  }
  console.log("database is up to date");
} finally {
  await client.end();
}
