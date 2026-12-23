"use server";

import { actionUser } from "@/lib/action-user";
import { isId } from "@/lib/event-server";
import { loggedOut } from "@/lib/logged-out";
import { change } from "@/lib/ngo-server";

/** Returns what went wrong, or nothing. The database checks that the event is theirs. */
export async function decide(id: string, decision: "confirmed" | "waitlisted" | "rejected") {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!isId(id)) return "Reload the page and try again.";
  return change(user.id, (client) => client.query("select public.decide_application($1, $2)", [id, decision]));
}
