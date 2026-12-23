import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { asUser } from "./db";
import type { Status } from "./ngo";
import { safeNext, withNext } from "./report";

// Read from the database once per request, so a session that was ended stops working at once.
export const getSession = cache(async () => auth().api.getSession({ headers: await headers() }));

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect(withNext("/login", safeNext((await headers()).get("x-path"))));
  return session.user;
}

export const isAdmin = cache((userId: string) =>
  asUser(userId, async (client) => {
    const { rowCount } = await client.query("select 1 from public.admins where user_id = public.current_user_id()");
    return rowCount === 1;
  }),
);

/** The status of the NGO this person runs, or nothing. Row Level Security shows only their own. */
export const runsNgo = cache((userId: string) =>
  asUser(userId, async (client) => {
    const { rows } = await client.query<{ legal_name: string; status: Status; can_publish: boolean }>(
      "select legal_name, status, public.ngo_can_publish(id) as can_publish from public.ngos where owner_id = $1",
      [userId],
    );
    return rows[0];
  }),
);

// Call in every admin page and every admin action, not only in a layout.
export async function requireAdmin() {
  const user = await requireUser();
  if (!(await isAdmin(user.id))) notFound();
  if (!user.twoFactorEnabled) redirect("/account");
  return user;
}
