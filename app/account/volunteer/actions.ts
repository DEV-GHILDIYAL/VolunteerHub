"use server";

import { change } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { parseContacts, parseLikes } from "@/lib/volunteer";
import { saveContactsWith, saveLikesWith } from "@/lib/volunteer-save";

// Each returns what went wrong, or nothing.

export async function saveLikes(data: FormData) {
  const user = await requireUser();
  return change(user.id, async (client) => saveLikesWith(client, user.id, parseLikes(data)));
}

export async function saveContacts(data: FormData) {
  const user = await requireUser();
  return change(user.id, async (client) => saveContactsWith(client, user.id, parseContacts(data)));
}
