"use server";

import { headers } from "next/headers";
import { actionUser } from "@/lib/action-user";
import { fileGuestReport } from "@/lib/guest-report";
import { isId } from "@/lib/event-server";
import { loggedOut } from "@/lib/logged-out";
import { openPhoto } from "@/lib/photos-server";
import { choice, InputError, text } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { reportKinds, type ReportKind } from "@/lib/report";

export type Target = { event?: string; ngo?: string; volunteer?: string; photo?: string };

function read(data: FormData, target: Target) {
  // The photo says enough. Nobody has to explain why.
  const details = text(data, "details", "What happened", 2000, { lines: true, optional: Boolean(target.photo) }) ?? "Nothing more was written.";
  if (details.length < 10) throw new InputError("Write a little more, so we understand what happened.");
  return { details, kind: choice(data.get("kind"), Object.keys(reportKinds) as ReportKind[], "Choose what it is about.") };
}
const idOf = (id?: string) => (isId(String(id)) ? id! : null);

/** Returns the reference number, or what went wrong. `guest` says that the form was for someone without an account. */
export async function sendReport(target: Target, data: FormData, guest = false): Promise<{ reference: string; gone?: boolean } | { error: string }> {
  const user = await actionUser();
  if (!user && guest) {
    try {
      const { kind, details } = read(data, target);
      const email = text(data, "email", "Your email", 254, { optional: true });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError("Enter a valid email, or leave it empty.");
      const address = (await headers()).get("cf-connecting-ip") ?? "";
      const result = await fileGuestReport({ kind, details, email, event: idOf(target.event), ngo: idOf(target.ngo), photo: idOf(target.photo) }, address);
      return "error" in result || !target.photo ? result : { ...result, gone: !(await openPhoto("", target.photo, true)) };
    } catch (error) {
      if (error instanceof InputError) return { error: error.message };
      throw error;
    }
  }
  if (!user) return { error: loggedOut };
  let reference = "";
  const error = await change(user.id, async (client) => {
    const { kind, details } = read(data, target);
    const { rows } = await client.query("select public.file_report($1, $2, $3, $4, $5, $6) as reference", [
      kind,
      ...[target.event, target.ngo, target.volunteer].map(idOf),
      details,
      idOf(target.photo),
    ]);
    reference = rows[0].reference;
  });
  return error ? { error } : { reference, gone: Boolean(target.photo) };
}
