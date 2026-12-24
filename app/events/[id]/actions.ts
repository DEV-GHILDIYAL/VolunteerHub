"use server";

import { actionUser } from "@/lib/action-user";
import { consume } from "@/lib/auth";
import { loggedOut } from "@/lib/logged-out";
import { choice, text } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { parseAnswers, parseContacts } from "@/lib/volunteer";
import { saveContactsWith } from "@/lib/volunteer-save";

// Each returns what went wrong, or nothing.

const tooMany = "You have joined and left many times. Wait an hour, then try again.";
const allowed = async (userId: string) => (await consume(`join:${userId}`, { window: 3600, max: 40 })).allowed;

export async function joinEvent(id: string, data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, async (client) => {
    // The form asks for these only the first time.
    if (data.has("emergency_phone")) await saveContactsWith(client, user.id, parseContacts(data));
    await client.query("select public.join_event($1, $2, $3)", [
      id,
      text(data, "needs", "Support you need", 500, { lines: true, optional: true }),
      JSON.stringify(parseAnswers(data)),
    ]);
  });
}

export async function leaveEvent(id: string) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, (client) => client.query("select public.leave_event($1)", [id]));
}

export async function giveFeedback(id: string, data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) =>
    client.query("select public.give_feedback($1, $2, $3)", [
      id,
      Number(choice(data.get("rating"), ["1", "2", "3", "4", "5"], "Choose how it was.")),
      text(data, "comment", "Your message", 1000, { lines: true, optional: true }),
    ]),
  );
}
