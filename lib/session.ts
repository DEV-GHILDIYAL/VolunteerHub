import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { asUser } from "./db";

// Read from the database once per request, so a session that was ended stops working at once.
export const getSession = cache(async () => auth().api.getSession({ headers: await headers() }));

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session.user;
}

export const isAdmin = cache((userId: string) =>
  asUser(userId, async (client) => {
    const { rowCount } = await client.query("select 1 from public.admins where user_id = public.current_user_id()");
    return rowCount === 1;
  }),
);

// Call in every admin page and every admin action, not only in a layout.
export async function requireAdmin() {
  const user = await requireUser();
  if (!(await isAdmin(user.id))) notFound();
  if (!user.twoFactorEnabled) redirect("/account");
  return user;
}
