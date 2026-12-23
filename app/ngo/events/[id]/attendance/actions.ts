"use server";

import { actionUser } from "@/lib/action-user";
import { isId, myEvent } from "@/lib/event-server";
import { clockOf, momentFor } from "@/lib/hours";
import { loggedOut } from "@/lib/logged-out";
import { InputError } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { volunteersOf } from "@/lib/volunteer-server";

/** What is written down for one person: clock times like 09:05, and the version that this was read at. */
export type Written = { arrived: string; left: string; absent: boolean; version: number };

/** Returns the new version, or what went wrong. If someone else was faster, also what is there now. The database checks everything again. */
export async function mark(eventId: string, id: string, written: Written): Promise<{ version: number } | { problem: string; now?: Written }> {
  const user = await actionUser();
  if (!user) return { problem: loggedOut };
  const event = await myEvent(user.id, String(eventId));
  if (!event || !isId(String(id))) return { problem: "Reload the page and try again." };
  const { arrived, left, absent } = written;
  let version: number | undefined;
  let stale = false;
  const problem = await change(user.id, async (client) => {
    const at = (clock: string, after?: Date | null) => {
      if (!clock || absent) return null;
      // A time that fits the event but comes before the arrival gets its own message from the database.
      const moment = (after && momentFor(event, String(clock), after)) || momentFor(event, String(clock));
      if (!moment) throw new InputError("This time is not within an hour of the event.");
      return moment;
    };
    const from = at(arrived);
    const { rows } = await client
      .query("select public.mark_attendance($1, $2, $3, $4, $5) as version", [id, from, at(left, from), absent === true, Number(written.version)])
      .catch((error: Error) => {
        stale = error.message === "ROW_CHANGED";
        throw error;
      });
    version = rows[0].version;
  });
  if (version !== undefined && !problem) return { version };
  const person = stale ? (await volunteersOf(user.id, event.id)).find((one) => one.id === id) : undefined;
  const now = person && {
    arrived: person.arrived_at ? clockOf(person.arrived_at) : "",
    left: person.left_at ? clockOf(person.left_at) : "",
    absent: person.absent,
    version: person.version,
  };
  return { problem: problem ?? "Something went wrong on our side. Try again in a minute.", now };
}

/** `seen` is the version of each person on the page. Returns what went wrong, or nothing. */
export async function submitList(eventId: string, seen: Record<string, number>) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (!isId(String(eventId))) return "Reload the page and try again.";
  return change(user.id, (client) => client.query("select public.submit_attendance($1, $2)", [eventId, JSON.stringify(seen)]));
}
