"use server";

import { emailsOf } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { isId } from "@/lib/event-server";
import { parseEventReview, type EventDecision } from "@/lib/event";
import { InputError, parseReview, text, type Decision } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { requireAdmin } from "@/lib/session";

// The reason stays on the site: emails never carry text that someone typed.
type News = [subject: string, text: string];
const news: Record<Decision, News> = {
  verified: ["Your NGO is verified", "We checked your NGO and approved it. Your page shows how long the approval lasts."],
  changes_requested: ["Your NGO application needs changes", "We looked at your application and need something changed. Your page says what."],
  rejected: ["Your NGO was not approved", "We could not approve your NGO. Your page gives the reason, and how to appeal if you still can."],
  suspended: ["Your NGO is suspended", "Your NGO cannot post events for now. Your page gives the reason."],
  reinstated: ["Your NGO is no longer suspended", "The suspension of your NGO has ended. Your page shows its status."],
};

const eventNews: Record<EventDecision, News> = {
  approved: ["Your event is published", "We checked your event, and everyone can see it now."],
  returned: ["Your event needs changes", "We read your event and need something changed before it can be published. Its page says what."],
  suspended: ["Your event is hidden", "Visitors cannot see your event any more. Its page gives the reason."],
  reinstated: ["Your event is visible again", "Visitors can see your event again."],
};

export async function review(id: string, submittedAt: string, data: FormData) {
  const admin = await requireAdmin();
  let told: { owner: string; decision: Decision } | undefined;
  const problem = await change(admin.id, async (client) => {
    const { decision, checks, reason, notes } = parseReview(data);
    const { rows } = await client.query<{ owner: string }>("select public.review_ngo($1, $2, $3, $4, $5, $6) as owner", [
      id,
      submittedAt,
      decision,
      checks,
      reason,
      notes,
    ]);
    told = { owner: rows[0]!.owner, decision };
  });
  if (!problem && told) tellOwner(told.owner, news[told.decision], "Open your NGO page", "/ngo");
  return problem;
}

export async function reviewEvent(id: string, sentAt: string | null, data: FormData) {
  const admin = await requireAdmin();
  let told: { owner: string; decision: EventDecision } | undefined;
  const problem = await change(admin.id, async (client) => {
    const { decision, reason } = parseEventReview(data);
    const { rows } = await client.query<{ owner: string }>("select public.review_event($1, $2, $3, $4) as owner", [id, sentAt, decision, reason]);
    told = { owner: rows[0]!.owner, decision };
  });
  if (!problem && told) tellOwner(told.owner, eventNews[told.decision], "Open your event", `/ngo/events/${id}`);
  return problem;
}

/** For one person, or for "everyone" at the event. */
export async function revokeHours(id: string, data: FormData) {
  const admin = await requireAdmin();
  return change(admin.id, async (client) => {
    const who = data.get("who");
    if (typeof who !== "string" || !(who === "everyone" || isId(who))) throw new InputError("Choose whose hours you take back.");
    await client.query("select public.revoke_hours($1, $2, $3)", [id, who === "everyone" ? null : who, text(data, "reason", "The reason", 500, { lines: true })]);
  });
}

/** These return what went wrong, or nothing. The database checks again that an admin asks. */
const asAdmin = async (sql: string, values: (data: FormData) => unknown[], data: FormData) => {
  const admin = await requireAdmin();
  return change(admin.id, (client) => client.query(sql, values(data)));
};
const answer = (data: FormData, label: string) => text(data, "text", label, 1000, { lines: true });

export const closeReport = async (id: string, data: FormData) =>
  asAdmin("select public.close_report($1, $2)", (form) => [id, answer(form, "The answer")], data);
export const suspendPerson = async (id: string, on: boolean, data: FormData) =>
  asAdmin("select public.suspend_person($1, $2, $3)", (form) => [id, on, answer(form, "The reason")], data);
export const reopenList = async (eventId: string) => asAdmin("select public.reopen_attendance($1)", () => [eventId], new FormData());
export const setPause = async (what: string, on: boolean) => asAdmin("select public.set_pause($1, $2)", () => [what, on], new FormData());

/** Nobody waits for the email, and a decision stands even if it cannot be sent. */
function tellOwner(owner: string, [subject, text]: News, button: string, path: string) {
  void emailsOf([owner])
    .then(async (emails) => {
      const to = emails.get(owner);
      if (to) await sendEmail({ to, subject, text, button, url: `${process.env.SITE_URL}${path}` });
    })
    .catch(() => console.error("An NGO was not told about a decision"));
}
