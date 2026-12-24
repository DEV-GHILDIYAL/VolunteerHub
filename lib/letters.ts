// The words of the emails about events and reports. Shared with the tests, so nothing here needs the server.

type About = { when: string; title?: string | null; ngo?: string | null };
type Page = "event" | "events" | "mine" | "ngo" | "hours" | "list" | "reports" | "reported" | "home";
export type Letter = { subject: string; text: string; button: string; page: Page };
type Words = { when: string; event: string; Event: string; yours: string; Yours: string };

/** Turns typed text into safe text for the HTML part of an email. */
export const safe = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// Typed text is allowed only here: the title and NGO name of an event, to people with a confirmed address
// who joined or run it. Never in emails about sign-up, passwords or confirming an address.
const news: Record<string, (words: Words) => [subject: string, text: string, button: string, page: Page]> = {
  confirmed: ({ when, event }) => ["Your place is confirmed", `You have a place at ${event} on ${when}. Its page shows where to go and whom to call.`, "Open the event", "event"],
  promoted: ({ when, Event }) => ["You have a place now", `A place became free, and you were next on the waiting list. ${Event} is on ${when}. If you cannot come, give up your place on its page, so the next person gets it.`, "Open the event", "event"],
  pending: ({ when, event }) => ["The NGO has your request", `You asked to join ${event} on ${when}. The NGO decides who gets a place. We will email you.`, "Open the event", "event"],
  waitlisted: ({ when, Event }) => ["You are on the waiting list", `${Event} on ${when} has no free place for you now. We will email you if you get one. Please do not go without a confirmed place.`, "Open the event", "event"],
  rejected: ({ when, event }) => ["You did not get a place", `The NGO could not give you a place at ${event} on ${when}. There are other events you can join.`, "See your events", "mine"],
  no_answer: ({ when, Event }) => ["You did not get a place", `${Event} on ${when} starts now, and you have no confirmed place. Please do not go there. There are other events you can join.`, "See other events", "events"],
  moving: ({ when, event }) => ["The time or place may change", `The NGO wants to change the time or place of ${event} on ${when}. We are checking the change. Look at its page or call the coordinator before you go.`, "Open the event", "event"],
  changed: ({ when, event, Event }) => ["The time or place of your event changed", `${event === "the event" ? "An event you joined" : Event} has a new time or place. It starts on ${when}, and its page shows where. Give up your place if you cannot come.`, "Open the event", "event"],
  kept: ({ when, event }) => ["Your event stays as it was", `The time and place of ${event} do not change. It starts on ${when}, at the place on its page.`, "Open the event", "event"],
  ended: ({ when, Event }) => ["Your event ended early", `${Event} on ${when} is over already. If you are still on your way, you do not need to go there any more. If you were there, the NGO records your hours.`, "Open the event", "event"],
  left: ({ when, event }) => ["You gave up your place", `You are not on the list of ${event} on ${when} any more. If that was a mistake, its page shows if you can still join again.`, "Open the event", "event"],
  contact: ({ when, event }) => ["New contact details for your event", `The meeting link or the coordinator’s phone number of ${event} on ${when} has changed. Use the new one on its page.`, "Open the event", "event"],
  cancelled: ({ when, Event }) => ["Your event is cancelled", `${Event} on ${when} will not take place. Please do not go there.`, "See your events", "mine"],
  // The title may be the reason, so it is not repeated.
  hidden: ({ when }) => ["Your event is on hold", `We have taken the event on ${when} off the site while we look at something. Please do not go there unless we write to you again.`, "See your events", "mine"],
  shown: ({ when, Event }) => ["Your event is on again", `${Event} on ${when} is back on the site, and you are still on its list. Look at its page for the time and the place.`, "Open the event", "event"],
  reminder: ({ when, event }) => ["Your event is coming up", `You have a place at ${event} on ${when}. If you can’t make it, give up your place on its page, so someone else can come.`, "Open the event", "event"],
  hours: ({ when, event }) => ["Your hours are recorded", `The NGO recorded your attendance at ${event} on ${when}. See your hours and certificate on your page. If something is wrong, call the coordinator within 72 hours of the end of the event.`, "See your hours", "hours"],
  no_show: ({ when, event }) => ["You were marked as absent", `The NGO wrote that you did not come to ${event} on ${when}. If you were there, call the coordinator within 72 hours of the end of the event. The number is on the event’s page.`, "Open the event", "event"],
  cleared: ({ when, event }) => ["Your attendance was changed", `The NGO took back what it wrote about you for ${event} on ${when}. If you were there, call the coordinator within 72 hours of the end of the event.`, "Open the event", "event"],
  revoked: ({ when, event }) => ["Your hours were taken back", `After a check, we took back the hours for ${event} on ${when}. Its certificate is no longer valid.`, "See your hours", "hours"],
  photos: ({ when, event }) => ["Photos of your event", `There are photos of ${event} on ${when}. Only the NGO and the people who came can see them. If you do not want to be in one, you can ask us there to remove it.`, "See the photos", "event"],
  attendance: ({ when, Yours }) => ["Record who came to your event", `${Yours} on ${when} is over, and some volunteers have no attendance yet. They get their hours only if you submit the list within 72 hours of the end.`, "Open the attendance list", "list"],
  reopened: ({ when, yours }) => ["Your attendance list is open again", `After a report, an admin opened the attendance list of ${yours} on ${when} for 48 hours. Check it, and submit it again if something was wrong.`, "Open the attendance list", "list"],
  applied: ({ when, yours }) => ["Someone wants to join your event", `A volunteer asked to join ${yours} on ${when}. More may ask in the next hour without another email.`, "See who asked", "ngo"],
  report: () => ["A report is waiting", "Someone sent a report. Read it in the admin area.", "Open the reports", "reports"],
  urgent_report: () => ["Urgent: a safety report is waiting", "Someone reported a danger, harassment or a risk to a child. Read it now.", "Open the reports", "reports"],
  answer: () => ["We answered your report", "An admin looked at your report and wrote an answer. You can read it on the report page.", "Read the answer", "reported"],
  suspended: () => ["Your account is suspended", "After a report about you, an admin suspended your account. You cannot log in, and you lost your places at coming events. If you think this is a mistake, our privacy notice says whom to write to.", "Open the privacy notice", "home"],
  unsuspended: () => ["Your account works again", "The suspension of your account has ended. You can log in and join events again.", "Open VolunteerHub", "home"],
};
const noTitle = new Set(["hidden", "report", "urgent_report", "answer", "suspended", "unsuspended"]);

/** Nothing for a kind we do not know. */
export function letter(kind: string, { when, title, ngo }: About): Letter | undefined {
  const words = news[kind];
  if (!words) return undefined;
  const name = title && !noTitle.has(kind) ? `“${title}”` : "";
  const [subject, text, button, page] = words({
    when: `${when} (India time)`,
    event: name ? name + (ngo ? ` by ${ngo}` : "") : "the event",
    Event: name ? name + (ngo ? ` by ${ngo}` : "") : "The event",
    yours: name ? `your event ${name}` : "your event",
    Yours: name ? `Your event ${name}` : "Your event",
  });
  return { subject: name ? `${subject}: ${title}` : subject, text, button, page };
}

export const paths: Record<Page, (id: string) => string> = {
  event: (id) => `/events/${id}`,
  events: () => "/events",
  mine: () => "/my-events",
  hours: () => "/my-hours",
  reports: () => "/admin/reports",
  reported: () => "/report",
  home: () => "/privacy",
  list: (id) => `/ngo/events/${id}/attendance`,
  ngo: (id) => `/ngo/events/${id}/volunteers`,
};
export const kinds = Object.keys(news);
