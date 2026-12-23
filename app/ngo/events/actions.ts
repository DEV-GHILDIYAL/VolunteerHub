"use server";

import { actionUser } from "@/lib/action-user";
import { consume } from "@/lib/auth";
import { parseEvent } from "@/lib/event";
import { isId, privateEvent } from "@/lib/event-server";
import { loggedOut } from "@/lib/logged-out";
import { InputError, text } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { tellAdmins } from "@/lib/tell-admins";

const tooMany = "You have made many changes. Wait an hour, then try again.";
const allowed = async (userId: string) => (await consume(`event:${userId}`, { window: 3600, max: 100 })).allowed;
const tell = (admins: string[]) => void tellAdmins(admins, "event").catch(() => console.error("Admins were not told about an event"));

/** Without `opened` it creates a draft. Its version is the one that the form showed. Returns the event's id, or what went wrong. */
export async function saveEvent(opened: { id: string; version: number } | null, data: FormData, copied?: string): Promise<{ id: string } | { error: string }> {
  const user = await actionUser();
  if (!user) return { error: loggedOut };
  if (!(await allowed(user.id))) return { error: tooMany };
  let saved: { id: string; tell: string[] | null } | undefined;
  const error = await change(user.id, async (client) => {
    if (opened && !isId(String(opened.id))) throw new InputError("Reload the page and try again.");
    const before = opened ? await privateEvent(client, opened.id, { proposed: true }) : undefined;
    const event = { ...parseEvent(data, new Date(), before), version: opened?.version };
    const { rows } = await client.query("select * from public.save_event($1, $2)", [opened?.id, JSON.stringify(event)]);
    saved = rows[0];
    if (!opened && copied && isId(String(copied))) await client.query("select public.copy_picture($1, $2)", [copied, rows[0].id]);
  });
  if (error || !saved) return { error: error ?? "Something went wrong on our side. Try again in a minute." };
  if (saved.tell) tell(saved.tell);
  return { id: saved.id };
}

// The rest return what went wrong, or nothing.

export async function publishEvent(id: string, data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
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
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, (client) =>
    client.query("select public.cancel_event($1, $2)", [id, text(data, "reason", "The reason", 500, { lines: true })]),
  );
}

/** For an event that runs and stops before its planned end. */
export async function endEvent(id: string, data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (data.get("accept") !== "on") return "Tick the box first.";
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, (client) => client.query("select public.end_event($1)", [id]));
}

export async function deleteDraft(id: string) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!(await allowed(user.id))) return tooMany;
  return change(user.id, async (client) => {
    const { rowCount } = await client.query("delete from public.events where id = $1", [id]);
    if (!rowCount) throw new InputError("Only an event that is not published can be deleted. Reload the page to see where it is.");
  });
}
