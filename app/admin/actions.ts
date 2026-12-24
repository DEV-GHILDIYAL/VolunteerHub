"use server";

import { actionUser } from "@/lib/action-user";
import { emailsOf } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { isId } from "@/lib/event-server";
import { parseEventReview, type EventDecision } from "@/lib/event";
import { loggedOut } from "@/lib/logged-out";
import { InputError, parseReview, text, type Decision } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { requireAdmin } from "@/lib/session";

// The reason stays on the site. The only typed text in an email is the title of an event (see lib/letters.ts).
type News = [subject: string, text: string];
const news: Record<Decision, News> = {
  verified: ["Your NGO is verified", "We checked your NGO and approved it. Your page shows how long the approval lasts."],
  changes_requested: ["Your NGO application needs changes", "We looked at your application and need something changed. Your page says what."],
  rejected: ["Your NGO was not approved", "We could not approve your NGO. Your page gives the reason, and how to appeal if you still can."],
  suspended: ["Your NGO is suspended", "Your NGO cannot post events for now. Your page gives the reason."],
  reinstated: ["Your NGO is no longer suspended", "The suspension of your NGO has ended. Your page shows its status."],
};

const eventNews: Record<EventDecision, News> = {
  approved: ["Your event is published", "We checked your event or your change to it, and everyone can see it now."],
  returned: ["Your event needs changes", "We read your event or your change to it, and need something different. Its page says what."],
  suspended: ["Your event is hidden", "Visitors cannot see your event any more. Its page gives the reason."],
  reinstated: ["Your event is visible again", "Visitors can see your event again."],
};

export async function review(id: string, submittedAt: string, data: FormData) {
  if (!(await actionUser())) return loggedOut;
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
  if (!(await actionUser())) return loggedOut;
  const admin = await requireAdmin();
  let told: { owner: string; decision: EventDecision; title?: string } | undefined;
  const problem = await change(admin.id, async (client) => {
    const { decision, reason } = parseEventReview(data);
    const { rows } = await client.query<{ owner: string }>("select public.review_event($1, $2, $3, $4) as owner", [id, sentAt, decision, reason]);
    const event = await client.query<{ title: string }>("select title from public.events where id = $1", [id]);
    told = { owner: rows[0]!.owner, decision, title: event.rows[0]?.title };
  });
  if (!problem && told) {
    const [subject, text] = eventNews[told.decision];
    // The title may be the reason why an event is hidden.
    const title = told.decision === "suspended" ? undefined : told.title;
    tellOwner(told.owner, [title ? `${subject}: ${title}` : subject, text], "Open your event", `/ngo/events/${id}`);
  }
  return problem;
}

/** "public" and "private" answer the NGO; "restore" and "delete" answer whoever wanted the photo gone. */
export async function reviewPhoto(id: string, decision: "public" | "private" | "restore" | "delete", data: FormData) {
  if (!(await actionUser())) return loggedOut;
  const admin = await requireAdmin();
  let owner = "";
  const problem = await change(admin.id, async (client) => {
    const reason = data.has("reason") ? text(data, "reason", "The reason", 500, { lines: true }) : null;
    owner = (await client.query("select public.review_photo($1, $2, $3) as owner", [id, decision, reason])).rows[0].owner;
  });
  if (!problem && decision !== "restore") {
    const said: Record<"public" | "private" | "delete", News> = {
      public: ["Your photo is public", "We looked at the photo you wanted to make public. Everyone can see it now on the page of the event."],
      private: ["Your photo stays private", "We did not make a photo of your event public. The photos page of the event says why."],
      delete: ["We removed a photo", "We deleted a photo of one of your events, because someone in it asked us to or because it broke our rules."],
    };
    tellOwner(owner, said[decision], "Open your events", "/ngo/events");
  }
  return problem;
}

/** Lets a waiting picture go online, or takes one away with a reason. */
export async function reviewPicture(id: string, ok: boolean, data: FormData) {
  if (!(await actionUser())) return loggedOut;
  const admin = await requireAdmin();
  let owner = "";
  const problem = await change(admin.id, async (client) => {
    const reason = ok ? null : text(data, "reason", "The reason", 500, { lines: true });
    owner = (await client.query("select public.review_picture($1, $2, $3) as owner", [id, ok, reason])).rows[0].owner;
  });
  if (!problem) {
    const said: News = ok
      ? ["Your picture is online", "We looked at your picture, and everyone can see it now."]
      : ["Your picture was not accepted", "We took your picture away. The page where you uploaded it says why, and you can choose another one."];
    tellOwner(owner, said, "Open your NGO page", "/ngo");
  }
  return problem;
}

/** For one person, or for "everyone" at the event. */
export async function revokeHours(id: string, data: FormData) {
  if (!(await actionUser())) return loggedOut;
  const admin = await requireAdmin();
  return change(admin.id, async (client) => {
    const who = data.get("who");
    if (typeof who !== "string" || !(who === "everyone" || isId(who))) throw new InputError("Choose whose hours you take back.");
    await client.query("select public.revoke_hours($1, $2, $3)", [id, who === "everyone" ? null : who, text(data, "reason", "The reason", 500, { lines: true })]);
  });
}

/** These return what went wrong, or nothing. The database checks again that an admin asks. */
const asAdmin = async (sql: string, values: (data: FormData) => unknown[], data: FormData) => {
  if (!(await actionUser())) return loggedOut;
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
