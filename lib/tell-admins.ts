import "server-only";
import { consume, emailsOf } from "./auth";
import { sendEmail } from "./email";

/** One email an hour for each kind, however many arrive. The admin page shows the full list. */
export async function tellAdmins(ids: string[], what: "NGO" | "event") {
  if (!(await consume(`admin-mail:${what}`, { window: 3600, max: 1 })).allowed) return;
  for (const to of (await emailsOf(ids)).values()) {
    await sendEmail({
      to,
      subject: `An ${what} is waiting to be checked`,
      text: `An ${what} was sent for checking. More may arrive in the next hour without another email. Open the admin area to see them all.`,
      button: "Open the admin area",
      url: `${process.env.SITE_URL}/admin`,
    });
  }
}
