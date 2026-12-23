import "server-only";
import { Pool, type PoolClient } from "pg";

const globalForDb = globalThis as unknown as { pools?: Record<string, Pool> };

function pool(variable: "DATABASE_URL" | "AUTH_DATABASE_URL") {
  const pools = (globalForDb.pools ??= {});
  if (!pools[variable]) {
    const connectionString = process.env[variable];
    if (!connectionString) throw new Error(`${variable} is not set`);
    const created = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 3000 });
    // Without a listener, a dropped idle connection crashes the process.
    created.on("error", (error) => console.error("Database connection lost:", error.message));
    pools[variable] = created;
  }
  return pools[variable];
}

// Connects as volunteerhub_app, which cannot bypass Row Level Security.
export const db = () => pool("DATABASE_URL");

// Connects as volunteerhub_auth, the only role that can read login data.
// Use it in lib/auth.ts and lib/mail.ts only.
export const authDb = () => pool("AUTH_DATABASE_URL");

// Runs queries as one signed-in user: Row Level Security shows only their rows.
export async function asUser<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((e: Error) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
}
