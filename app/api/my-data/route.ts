import { consume } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { getSession } from "@/lib/session";

/** A copy of everything we hold about the person who is logged in. */
export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Log in first", { status: 401 });
  const user = session.user.id;
  if (!(await consume(`my-data:${user}`, { window: 3600, max: 10 })).allowed) {
    return new Response("You have downloaded this many times. Wait an hour, then try again.", { status: 429 });
  }
  const data = await asUser(user, async (client) => (await client.query("select public.my_data() as data")).rows[0].data);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="volunteerhub-my-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
