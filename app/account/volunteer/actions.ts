"use server";

import { actionUser } from "@/lib/action-user";
import { loggedOut } from "@/lib/logged-out";
import { change } from "@/lib/ngo-server";
import { hasContacts, parseContacts, parseLikes } from "@/lib/volunteer";
import { saveContactsWith, saveLikesWith } from "@/lib/volunteer-save";
import { myContacts } from "@/lib/volunteer-server";

/** Saves both in one step. Returns what went wrong, or nothing. */
export async function saveLikes(data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  const saved = await myContacts(user.id);
  return change(user.id, async (client) => {
    await saveLikesWith(client, user.id, parseLikes(data));
    // Nobody needs these before they join an event in person. Once saved, they can be changed but not emptied.
    if (saved || hasContacts(data)) await saveContactsWith(client, user.id, parseContacts(data));
  });
}
