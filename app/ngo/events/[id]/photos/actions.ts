"use server";

import { actionUser } from "@/lib/action-user";
import { loggedOut } from "@/lib/logged-out";
import { change } from "@/lib/ngo-server";
import { tellAdmins } from "@/lib/tell-admins";

// Each returns what went wrong, or nothing.

export async function removePhoto(id: string) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) => client.query("select public.remove_photo($1)", [id]));
}

export async function askPublic(id: string, on: boolean) {
  const user = await actionUser();
  if (!user) return loggedOut;
  let admins: string[] | null = null;
  const problem = await change(user.id, async (client) => {
    admins = (await client.query("select public.ask_public($1, $2) as ids", [id, on])).rows[0].ids;
  });
  if (admins) void tellAdmins(admins, "photo").catch(() => console.error("Admins were not told about a photo"));
  return problem;
}
