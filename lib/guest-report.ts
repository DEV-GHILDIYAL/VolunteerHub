import "server-only";
import { createHash } from "node:crypto";
import { consume } from "./auth";
import { authDb } from "./db";
import { explain } from "./ngo-server";
import { homeOf, type ReportKind } from "./report";

type Guest = { kind: ReportKind; details: string; email: string | null; event: string | null; ngo: string | null; photo: string | null };

/** A report from someone without an account, for example the parent of a child in a photo. */
export async function fileGuestReport({ kind, details, email, event, ngo, photo }: Guest, address: string): Promise<{ reference: string } | { error: string }> {
  // Hashed, so the table never holds the address itself. People on one Wi-Fi share an address, so it is not very tight.
  const from = createHash("sha256").update(homeOf(address)).digest("hex");
  if (!(await consume(`guest-report:${from}`, { window: 24 * 3600, max: address ? 15 : 100 })).allowed) {
    return { error: "Many reports came from your internet connection today. Log in to send another one, or try again tomorrow. In danger, call 112." };
  }
  try {
    const { rows } = await authDb().query<{ reference: string }>("select auth.file_guest_report($1, $2, $3, $4, $5, $6) as reference", [kind, event, ngo, photo, details, email]);
    return rows[0]!;
  } catch (error) {
    if ((error as Error).message === "TOO_MANY_REPORTS") {
      return { error: "We got very many reports today, so this way is closed until tomorrow. Log in or create an account to send it now. In danger, call 112." };
    }
    return { error: explain(error) };
  }
}
