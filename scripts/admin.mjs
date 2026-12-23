// Adds or removes an admin. There is no way to do this from the website.
//   node scripts/admin.mjs add person@example.org
//   node scripts/admin.mjs remove person@example.org
import pg from "pg";

const [action, email] = process.argv.slice(2);
if (!["add", "remove"].includes(action) || !email) {
  console.error("Use: node scripts/admin.mjs add|remove <email>");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
await client.connect();
try {
  await client.query("begin");
  const { rows } = await client.query(
    'select id, "emailVerified" as verified, "twoFactorEnabled" as two_factor from auth."user" where email = lower($1) for update',
    [email],
  );
  const user = rows[0];
  if (!user) throw new Error("No account has this email.");
  if (action === "add") {
    if (!user.verified) throw new Error("This person has not confirmed their email yet.");
    if (!user.two_factor) throw new Error("This person must turn on two-factor login first, on their account page.");
    await client.query("insert into public.admins (user_id) values ($1) on conflict do nothing", [user.id]);
  } else {
    await client.query("delete from public.admins where user_id = $1", [user.id]);
  }
  // They log in again, so an admin session always began with a second factor.
  await client.query('delete from auth.session where "userId" = $1', [user.id]);
  await client.query("commit");
  console.log(action === "add" ? "Admin added. They need to log in again." : "Admin removed.");
} catch (error) {
  await client.query("rollback");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
