import "server-only";
import { cache } from "react";
import { asUser } from "./db";
import type { EventSummary } from "./event-server";
import { suggestable } from "./event-server";
import { whyItFits, type Answer, type Contacts, type Likes, type Standing } from "./volunteer";

export type MyEvent = {
  id: string;
  title: string;
  starts_at: Date;
  ends_at: Date;
  mode: "in_person" | "online";
  city: string | null;
  ngo_name: string;
  status: Standing;
  /** "hidden": an admin or the NGO's check took it off the site for now. */
  state: "on" | "hidden" | "cancelled";
  line: number | null;
  venue: string | null;
  coordinator_name: string | null;
  coordinator_phone: string | null;
  meeting_url: string | null;
  minutes: number;
  /** Of the certificate for this event. */
  code: string | null;
  rated: boolean;
  /** The NGO wants another time or place, and an admin has not checked it yet. */
  change_waiting: boolean;
};
export type Volunteer = {
  id: string;
  name: string;
  status: "pending" | "confirmed" | "waitlisted" | "attended" | "no_show";
  queued_at: Date;
  needs: string | null;
  answers: Answer[] | null;
  phone: string | null;
  emergency_name: string | null;
  emergency_phone: string | null;
  arrived_at: Date | null;
  left_at: Date | null;
  absent: boolean;
  minutes: number;
  /** An admin took the hours back. */
  revoked: boolean;
  /** Of what is written down, 0 for nothing. A save names the version it changes. */
  version: number;
};

export const myEvents = (userId: string) =>
  asUser(userId, async (client) => (await client.query<MyEvent>("select * from public.my_events()")).rows);
export const myPlace = (userId: string, eventId: string) =>
  asUser(userId, async (client) => (await client.query<MyEvent>("select * from public.my_events($1)", [eventId])).rows[0]);

export const myLikes = cache((userId: string) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<Likes>("select city, state, causes, languages, skills, days, mode from public.volunteers where user_id = $1", [userId])).rows[0],
  ),
);
export const myContacts = (userId: string) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<Contacts>("select phone, emergency_name, emergency_phone from public.volunteer_private where user_id = $1", [userId])).rows[0],
  );

export const volunteersOf = (userId: string, eventId: string) =>
  asUser(userId, async (client) => (await client.query<Volunteer>("select * from public.event_volunteers($1)", [eventId])).rows);

/** The four events that fit this person best, with the reason for each. */
export async function pickedFor(userId: string, likes: Likes): Promise<(EventSummary & { why: string })[]> {
  const events = await suggestable(userId);
  return events
    .map((event) => ({ ...event, ...whyItFits(event, likes) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points || a.starts_at.getTime() - b.starts_at.getTime())
    .slice(0, 4);
}

/** What this person answered to the questions of the NGO. */
export const myAnswers = (userId: string, eventId: string) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<{ answers: Answer[] | null }>("select answers from public.applications where event_id = $1 and user_id = $2", [eventId, userId])).rows[0]?.answers,
  );
