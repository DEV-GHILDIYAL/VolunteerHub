import "server-only";
import { consume, emailsOf } from "./auth";
import { sendEmail } from "./email";

/** One email an hour for each kind, however many arrive. The admin page shows the full list. */
export async function tellAdmins(ids: string[], what: "NGO" | "event" | "picture" | "photo") {
  if (!(await consume(`admin-mail:${what}`, { window: 3600, max: 1 })).allowed) return;
  const one = what === "picture" || what === "photo" ? `A ${what}` : `An ${what}`;
  for (const to of (await emailsOf(ids)).values()) {
    await sendEmail({
      to,
      subject: `${one} is waiting to be checked`,
      text: `${one} was sent for checking. More may arrive in the next hour without another email. Open the admin area to see them all.`,
      button: "Open the admin area",
      url: `${process.env.SITE_URL}/admin`,
    });
  }
}
