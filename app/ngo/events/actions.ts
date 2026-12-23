"use server";

import { consume } from "@/lib/auth";
import { parseEvent } from "@/lib/event";
import { InputError, text } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { tellAdmins } from "@/lib/tell-admins";

const tooMany = "You have made many changes. Wait an hour, then try again.";
const allowed = async (userId: string) => (await consume(`event:${userId}`, { window: 3600, max: 100 })).allowed;
const tell = (admins: string[]) => void tellAdmins(admins, "event").catch(() => console.error("Admins were not told about an event"));

/** Without an id it creates a draft. Returns the event's id, or what went wrong. */
export async function saveEvent(id: string | null, data: FormData): Promise<{ id: string } | { error: string }> {
  const user = await requireUser();
  if (!(await allowed(user.id))) return { error: tooMany };
  let saved: { id: string; tell: string[] | null } | undefined;
  const error = await change(user.id, async (client) => {
    const { rows } = await client.query("select * from public.save_event($1, $2)", [id, JSON.stringify(parseEvent(data))]);
    saved = rows[0];
  });
  if (error || !saved) return { error: error ?? "Something went wrong on our side. Try again in a minute." };
  if (saved.tell) tell(saved.tell);
  return { id: saved.id };
}

// The rest return what went wrong, or nothing.

export async function publishEvent(id: string, data: FormData) {
  const user = await requireUser();
  if (data.get("accept") !== "on") return "Tick the box first.";
  if (!(await allowed(user.id))) return tooMany;
  let admins: string[] | null = null;
  const problem = await change(user.id, async (client) => {
    admins = (await client.query("select public.publish_event($1) as ids", [id])).rows[0].ids;
  });
  if (!problem && admins) tell(admins);
  return problem;
}

export async function cancelEvent(id: string, data: FormData) {
  const user = await requireUser();
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, (client) =>
    client.query("select public.cancel_event($1, $2)", [id, text(data, "reason", "The reason", 500, { lines: true })]),
  );
}

export async function deleteDraft(id: string) {
  const user = await requireUser();
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, async (client) => {
    const { rowCount } = await client.query("delete from public.events where id = $1", [id]);
    if (!rowCount) throw new InputError("Only an event that is not published can be deleted. Reload the page to see where it is.");
  });
}
