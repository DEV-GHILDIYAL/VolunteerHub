import "server-only";
import { authDb } from "./db";
import { sendEmail } from "./email";
import { formatMoment } from "./event";
import { letter, paths } from "./letters";

// The database decides who hears what, in the same step as the change itself, so an email is never
// forgotten and never sent for something that did not happen. This only empties that queue.

type Mail = { id: string; tries: number; email: string; kind: string; event_id: string; starts_at: Date; title?: string | null; ngo?: string | null };

async function sendWaiting() {
  const { rows } = await authDb().query<Mail>("select * from auth.take_mail()");
  for (const { id, tries, email, kind, event_id, starts_at, title, ngo } of rows) {
    const news = letter(kind, { when: formatMoment(starts_at), title, ngo });
    if (news) {
      const { subject, text, button, page } = news;
      if (!(await sendEmail({ to: email, subject, text, button, url: `${process.env.SITE_URL}${paths[page](event_id)}` }))) continue;
    }
    // If the same news was queued again meanwhile, its count started again and it stays.
    await authDb().query("delete from auth.mail where id = $1 and tries = $2", [id, tries]);
  }
  return rows.length;
}

export function startMail() {
  let last = 0;
  let cleaned = 0;
  const run = async () => {
    try {
      if (Date.now() - last > 60_000) {
        last = Date.now();
        await authDb().query("select auth.queue_reminders()");
      }
      if (Date.now() - cleaned > 3600_000) {
        cleaned = Date.now();
        await authDb().query("select auth.clean_up()");
      }
      while (await sendWaiting());
    } catch (error) {
      console.error("Waiting emails were not sent:", (error as { code?: string }).code ?? (error as Error).name);
    }
    setTimeout(run, 3000).unref();
  };
  setTimeout(run, 3000).unref();
}
