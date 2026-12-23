"use server";

import { isId, myEvent } from "@/lib/event-server";
import { momentFor } from "@/lib/hours";
import { InputError } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";

type Mark = { arrived: string; left: string; absent: boolean };

/** Clock times like 09:05. Returns what went wrong, or nothing. The database checks everything again. */
export async function mark(eventId: string, id: string, { arrived, left, absent }: Mark) {
  const user = await requireUser();
  const event = await myEvent(user.id, String(eventId));
  if (!event || !isId(String(id))) return "Reload the page and try again.";
  return change(user.id, async (client) => {
    const at = (clock: string) => {
      if (!clock || absent) return null;
      const moment = momentFor(event, String(clock));
      if (!moment) throw new InputError("This time is not within an hour of the event.");
      return moment;
    };
    await client.query("select public.mark_attendance($1, $2, $3, $4)", [id, at(arrived), at(left), absent === true]);
  });
}

export async function submitList(eventId: string) {
  const user = await requireUser();
  if (!isId(String(eventId))) return "Reload the page and try again.";
  return change(user.id, (client) => client.query("select public.submit_attendance($1)", [eventId]));
}
