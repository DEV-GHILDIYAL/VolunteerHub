import "server-only";
import type { PoolClient } from "pg";
import { asUser } from "./db";
import { InputError, type DocumentKind, type Status } from "./ngo";

export type Ngo = {
  id: string;
  owner_id: string;
  legal_name: string;
  kind: "trust" | "society" | "section8";
  registration_number: string;
  state: string;
  registered_on: string;
  expires_on: string | null;
  darpan_id: string | null;
  address: string;
  website: string | null;
  causes: string[];
  description: string;
  contact_name: string | null;
  contact_role: string | null;
  contact_phone: string | null;
  complaints_name: string | null;
  complaints_email: string | null;
  status: Status;
  status_reason: string | null;
  appealed: boolean;
  /** Text with all its digits, because a Date would round it. */
  submitted_at: string | null;
  verified_until: string | null;
  can_publish: boolean;
};
export type NgoDocument = { id: string; kind: DocumentKind; mime: string; size: number; uploaded_at: Date };

const columns = `id, owner_id, legal_name, kind, registration_number, state, registered_on::text, expires_on::text, darpan_id,
  address, website, causes, description, contact_name, contact_role, contact_phone, complaints_name, complaints_email,
  status, status_reason, appealed, submitted_at::text, verified_until::text, public.ngo_can_publish(id) as can_publish`;

async function load(client: PoolClient, where: "id" | "owner_id", value: string) {
  const ngo = (await client.query<Ngo>(`select ${columns} from public.ngos where ${where} = $1`, [value])).rows[0];
  if (!ngo) return undefined;
  const { rows } = await client.query<NgoDocument>(
    "select id, kind, mime, size, uploaded_at from public.ngo_documents where ngo_id = $1",
    [ngo.id],
  );
  return { ngo, files: rows };
}

export const myNgo = (userId: string) => asUser(userId, (client) => load(client, "owner_id", userId));
export const ngoById = (client: PoolClient, id: string) => load(client, "id", id);

export const isOpen = (status: Status) => status === "draft" || status === "changes_requested";

const messages: Record<string, string> = {
  NOT_OPEN: "This application cannot be changed right now. Reload the page to see where it is.",
  NOT_COMPLETE: "Something required is still missing. Check the details, contact and documents.",
  EXPIRED: "This registration has expired.",
  BAD_FILE: "This file is not a PDF, JPG or PNG.",
  BAD_PICTURE: "This is not a JPG, PNG or WebP picture. Choose another one.",
  PHOTOS_CLOSED: "Photos can be added from the start of the event until 60 days after its end.",
  TOO_MANY_PHOTOS: "An event can have 50 photos at most. Remove one first.",
  TOO_MANY_PUBLIC: "Five photos of an event can be public at most. Take one back first.",
  QUESTIONS_CHANGED: "The NGO has just changed its questions. Reload the page, then join again.",
  ANSWERS_REQUIRED: "Answer all questions of the NGO.",
  TOO_BIG: "This file is larger than 5 MB.",
  STORAGE_FULL: "We cannot take more files right now. Try again tomorrow.",
  NOT_ALLOWED: "You cannot do this.",
  OWN_NGO: "You cannot decide about your own NGO. Ask another admin.",
  CHANGED: "This changed after you opened it. Reload the page and look again.",
  REASON_REQUIRED: "Write the reason. The NGO will read it.",
  NOTES_REQUIRED: "Write private notes: which record you found, and how you contacted the NGO.",
  CHECKS_REQUIRED: "Tick every check before you approve.",
  NGO_NOT_VERIFIED: "Only an NGO with a current approval can do this. Your NGO page shows where yours is.",
  EVENT_CLOSED: "This event cannot be changed any more. Reload the page to see where it is.",
  EVENT_IN_PAST: "The start and the last time to join must be in the future.",
  EVENT_CHANGED:
    "Someone else changed this event after you opened it. Your changes are not saved. Open the event in a new tab to see what is new, then reload this page and make your changes again.",
  EVENT_STARTED: "This event has started, so it cannot be cancelled. End it early instead. Then the attendance list stays open.",
  HOURS_GIVEN: "Hours were already given, so the time cannot change. Return this change to the NGO.",
  CHANGE_TOO_LATE: "It is too late for this new time: the event has started, or the new start has passed. Return the change to the NGO.",
  LISTS_OPEN:
    "You have an event in the next 7 days, or attendance that is not finished. While we check your NGO again, its events and lists are closed. Finish them first, then change the details.",
  LINK_REQUIRED: "Add the meeting link. Only confirmed volunteers see it.",
  TOO_MANY_TODAY: "You have created many events today. Try again tomorrow.",
  TOO_MANY_LIVE: "A new NGO can have 3 coming events at a time. Wait until one is over, or cancel one.",
  CANCEL_REASON_REQUIRED: "Write why the event is cancelled.",
  JOIN_CLOSED: "This event is not open for joining any more.",
  LEAVE_CLOSED: "This event has started, so the list cannot change any more.",
  NOT_ACCEPTED: "The NGO could not give you a place at this event.",
  OWN_EVENT: "This is your own NGO’s event, so you cannot join it as a volunteer.",
  TOO_YOUNG: "You are younger than the minimum age for this event.",
  CONTACT_REQUIRED: "Add your phone number and an emergency contact first.",
  BUSY: "You already have a place at another event at this time. Give that one up first.",
  VOLUNTEER_BUSY: "This person now has a place at another event at the same time.",
  EVENT_FULL: "Every place is taken. Raise the number of volunteers first, or put this person on the waiting list.",
  MODE_LOCKED: "People have joined, so it cannot change between in person and online. Cancel it and make a new event.",
  CAPACITY_TOO_LOW: "More people than that already have a confirmed place.",
  ATTENDANCE_CLOSED: "The attendance list is open from an hour before the event until 72 hours after it.",
  HOURS_REVOKED: "An admin took these hours back, so they cannot be given again.",
  WRONG_TIMES: "The time someone left must be after the time they arrived.",
  OUTSIDE_EVENT: "This time is in the future, or not within an hour of the event.",
  ELSEWHERE: "Another NGO wrote down this person at its own event for a part of this time. Ask the person, and fill in only the time they were with you.",
  ROW_CHANGED: "Someone else changed this after you opened the list. Reload the page and look again.",
  LIST_CHANGED: "Someone else changed this list after you opened it. Nothing is submitted. Reload the page, check the times and submit again.",
  LEFT_MISSING: "Someone has an arrival time but no leaving time. Add it first.",
  REVOKE_REASON_REQUIRED: "Write why you take the hours back.",
  NO_HOURS: "There are no hours to take back.",
  FEEDBACK_CLOSED: "You can give feedback once, up to 30 days after an event you attended.",
  TOO_MANY_REPORTS: "You have sent many reports today. Reports about safety still work. Send the rest tomorrow.",
  REPORT_TARGET_GONE: "We cannot find this any more. Send it as a general report and say what it is about.",
  ATTENDANCE_REPORT_CLOSED: "You can report your attendance up to 14 days after an event where you had a place.",
  ANSWER_REQUIRED: "Write an answer first.",
  PAUSED: "This is paused for the whole site right now. Try again tomorrow.",
  DUPLICATE: "Another NGO is already approved with this registration number, type and state.",
};

/** What an error means, in plain words. */
export function explain(error: unknown): string {
  if (error instanceof InputError) return error.message;
  const { code, message } = error as { code?: string; message: string };
  // P0001 is raised by our own functions; 42501 is a row the person may not change.
  const known = code === "P0001" ? messages[message] : code === "42501" ? messages.NOT_OPEN : undefined;
  if (known) return known;
  // The full error can contain what the person typed.
  console.error("A change was not saved:", code ?? "unknown error");
  return "Something went wrong on our side. Try again in a minute.";
}

/** Runs a change and returns what went wrong in plain words, or nothing. */
export async function change(userId: string, work: (client: PoolClient) => Promise<unknown>): Promise<string | undefined> {
  try {
    await asUser(userId, work);
  } catch (error) {
    return explain(error);
  }
}
