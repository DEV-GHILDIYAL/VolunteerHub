"use server";

import { isId } from "@/lib/event-server";
import { choice, InputError, needed } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { reportKinds, type ReportKind } from "@/lib/report";
import { requireUser } from "@/lib/session";

export type Target = { event?: string; ngo?: string; volunteer?: string };

/** Returns the reference number, or what went wrong. */
export async function sendReport(target: Target, data: FormData): Promise<{ reference: string } | { error: string }> {
  const user = await requireUser();
  let reference = "";
  const error = await change(user.id, async (client) => {
    const details = needed(data, "details", "What happened", 2000, { lines: true });
    if (details.length < 10) throw new InputError("Write a little more, so we understand what happened.");
    const ids = [target.event, target.ngo, target.volunteer].map((id) => (isId(String(id)) ? id : null));
    const { rows } = await client.query("select public.file_report($1, $2, $3, $4, $5) as reference", [
      choice(data.get("kind"), Object.keys(reportKinds) as ReportKind[], "Choose what it is about."),
      ...ids,
      details,
    ]);
    reference = rows[0].reference;
  });
  return error ? { error } : { reference };
}
