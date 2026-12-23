import "server-only";
import { authDb } from "./db";
import { sendEmail } from "./email";
import { formatMoment } from "./event";

// The database decides who hears what, in the same step as the change itself, so an email is never
// forgotten and never sent for something that did not happen. This only empties that queue.

type Mail = { id: string; tries: number; email: string; kind: string; event_id: string; starts_at: Date };
type Page = "event" | "mine" | "ngo" | "hours" | "list" | "reports" | "reported" | "home";

// No event name here: emails never carry text that someone typed.
const news: Record<string, (when: string) => [subject: string, text: string, button: string, page: Page]> = {
  confirmed: (when) => ["Your place is confirmed", `You have a place at the event on ${when} (India time). Its page shows where to go and whom to call.`, "Open the event", "event"],
  promoted: (when) => ["You have a place now", `A place became free, and you were next on the waiting list. The event is on ${when} (India time). If you cannot come, give up your place on its page, so the next person gets it.`, "Open the event", "event"],
  pending: (when) => ["The NGO has your request", `You asked to join the event on ${when} (India time). The NGO decides who gets a place. We will email you.`, "Open the event", "event"],
  waitlisted: (when) => ["You are on the waiting list", `The event on ${when} (India time) has no free place for you now. We will email you if you get one. Please do not go without a confirmed place.`, "Open the event", "event"],
  rejected: (when) => ["You did not get a place", `The NGO could not give you a place at the event on ${when} (India time). There are other events you can join.`, "See your events", "mine"],
  changed: (when) => ["The time or place of your event changed", `An event you joined has a new time or place. It now starts on ${when} (India time). Look at its page again, and give up your place if you cannot come.`, "Open the event", "event"],
  cancelled: (when) => ["Your event is cancelled", `The event on ${when} (India time) will not take place. Please do not go there.`, "See your events", "mine"],
  hidden: (when) => ["Your event is on hold", `We have taken the event on ${when} (India time) off the site while we look at something. Please do not go there unless we write to you again.`, "See your events", "mine"],
  shown: (when) => ["Your event is on again", `The event on ${when} (India time) is back on the site, and you are still on its list.`, "Open the event", "event"],
  reminder: (when) => ["Your event is coming up", `You have a place at the event on ${when} (India time). If you can’t make it, give up your place on its page, so someone else can come.`, "Open the event", "event"],
  hours: (when) => ["Your hours are recorded", `The NGO recorded your attendance at the event on ${when} (India time). See your hours and certificate on your page. If something is wrong, call the coordinator within 72 hours of the end of the event.`, "See your hours", "hours"],
  no_show: (when) => ["You were marked as absent", `The NGO wrote that you did not come to the event on ${when} (India time). If you were there, call the coordinator within 72 hours of the end of the event. The number is on the event’s page.`, "Open the event", "event"],
  revoked: (when) => ["Your hours were taken back", `After a check, we took back the hours for the event on ${when} (India time). Its certificate is no longer valid.`, "See your hours", "hours"],
  attendance: (when) => ["Record who came to your event", `Your event on ${when} (India time) is over, and some volunteers have no attendance yet. They get their hours only if you submit the list within 72 hours of the end.`, "Open the attendance list", "list"],
  report: () => ["A report is waiting", "Someone sent a report. Read it in the admin area.", "Open the reports", "reports"],
  urgent_report: () => ["Urgent: a safety report is waiting", "Someone reported a danger, harassment or a risk to a child. Read it now.", "Open the reports", "reports"],
  answer: () => ["We answered your report", "An admin looked at your report and wrote an answer. You can read it on the report page.", "Read the answer", "reported"],
  suspended: () => ["Your account is suspended", "After a report about you, an admin suspended your account. You cannot log in, and you lost your places at coming events. If you think this is a mistake, our privacy notice says whom to write to.", "Open the privacy notice", "home"],
  unsuspended: () => ["Your account works again", "The suspension of your account has ended. You can log in and join events again.", "Open VolunteerHub", "home"],
  reopened: (when) => ["Your attendance list is open again", `After a report, an admin opened the attendance list of your event on ${when} (India time) for 48 hours. Check it, and submit it again if something was wrong.`, "Open the attendance list", "list"],
  applied: (when) => ["Someone wants to join your event", `A volunteer asked to join your event on ${when} (India time). More may ask in the next hour without another email.`, "See who asked", "ngo"],
};
const paths: Record<Page, (id: string) => string> = {
  event: (id) => `/events/${id}`,
  mine: () => "/my-events",
  hours: () => "/my-hours",
  reports: () => "/admin/reports",
  reported: () => "/report",
  home: () => "/privacy",
  list: (id) => `/ngo/events/${id}/attendance`,
  ngo: (id) => `/ngo/events/${id}/volunteers`,
};

async function sendWaiting() {
  const { rows } = await authDb().query<Mail>("select * from auth.take_mail()");
  for (const { id, tries, email, kind, event_id, starts_at } of rows) {
    const letter = news[kind]?.(formatMoment(starts_at));
    if (letter) {
      const [subject, text, button, page] = letter;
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
