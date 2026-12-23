import "server-only";
import type { PoolClient } from "pg";
import { cache } from "react";
import { asUser } from "./db";
import type { EventStatus, Filters, joinTypes, modes } from "./event";

export type EventSummary = {
  id: string;
  title: string;
  cause: string;
  starts_at: Date;
  ends_at: Date;
  closes_at: Date;
  mode: keyof typeof modes;
  city: string | null;
  status: EventStatus;
  capacity: number;
  confirmed_count: number;
  /** An admin opened the closed attendance list again until then. */
  reopened_until: Date | null;
  join_type: keyof typeof joinTypes;
  ngo_name: string;
};
export type Event = EventSummary & {
  ngo_id: string;
  description: string;
  work: string;
  venue: string | null;
  state: string | null;
  pin: string | null;
  map_url: string | null;
  minimum_age: number;
  risks: string | null;
  first_aid: string | null;
  women_facilities: string | null;
  languages: string[];
  bring: string | null;
  provided: string | null;
  accessibility: string | null;
  status_reason: string | null;
  reason_public: boolean;
  /** Text with all its digits, because a Date would round it. */
  sent_at: string | null;
};
export type PrivateEvent = Event & {
  owner_id: string;
  coordinator_name: string;
  coordinator_phone: string;
  meeting_url: string | null;
};
export type PublicNgo = {
  id: string;
  legal_name: string;
  kind: "trust" | "society" | "section8";
  registration_number: string;
  state: string;
  darpan_id: string | null;
  website: string | null;
  causes: string[];
  description: string;
  checked_at: Date;
  verified_until: string;
  is_current: boolean;
};

export const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);

const summary = `e.id, e.title, e.cause, e.starts_at, e.ends_at, e.closes_at, e.mode, e.city, e.status, e.capacity, e.confirmed_count,
  e.reopened_until, e.join_type, n.legal_name as ngo_name`;
const full = `${summary}, e.ngo_id, e.description, e.work, e.venue, e.state, e.pin, e.map_url, e.minimum_age,
  e.risks, e.first_aid, e.women_facilities, e.languages, e.bring, e.provided, e.accessibility, e.status_reason, e.reason_public, e.sent_at::text`;

// Public pages read as a visitor, even for an NGO or an admin, so they always show what everyone sees.
const asVisitor = <T>(work: (client: PoolClient) => Promise<T>) => asUser("", work);

export const publicEvent = cache((id: string) =>
  asVisitor(async (client) => {
    const { rows } = await client.query<Event>(
      `select ${full} from public.events e join lateral public.public_ngo(e.ngo_id) n on true where e.id = $1`,
      [id],
    );
    const event = rows[0];
    return event && { ...event, status_reason: event.reason_public ? event.status_reason : null };
  }),
);

export const PAGE = 20;

/** Events that have not started, soonest first. One more than a page, to know if there is a next one. */
export const publicEvents = ({ cause, city, mode, from, page, ngo }: Filters & { ngo?: string }) =>
  asVisitor(async (client) => {
    const { rows } = await client.query<EventSummary>(
      `select ${summary} from public.events e join lateral public.public_ngo(e.ngo_id) n on true
       where e.status = 'published' and e.starts_at > now()
         and ($1::text is null or e.cause = $1) and ($2::text is null or e.city ilike $2) and ($3::text is null or e.mode = $3)
         and ($4::timestamptz is null or e.starts_at >= $4) and ($5::uuid is null or e.ngo_id = $5)
       order by e.starts_at, e.id limit ${PAGE + 1} offset $6`,
      [
        cause,
        city && `${city.replace(/[\\%_]/g, "\\$&")}%`,
        mode,
        from && new Date(`${from}T00:00:00+05:30`),
        ngo,
        (page - 1) * PAGE,
      ],
    );
    return { events: rows.slice(0, PAGE), more: rows.length > PAGE };
  });

/** Coming events this person could still join, for lib/volunteer-server.ts to sort. */
export const suggestable = (userId: string) =>
  asUser(
    userId,
    async (client) =>
      (
        // shortcut: the next 300, score in the database when there are more
        await client.query<EventSummary & Pick<Event, "state" | "languages">>(
          `select ${summary}, e.state, e.languages from public.events e join lateral public.public_ngo(e.ngo_id) n on true
           where e.status = 'published' and e.closes_at > now() and e.confirmed_count < e.capacity
             and not exists (select from public.applications a where a.event_id = e.id and a.user_id = $1)
             and not exists (select from public.ngos o where o.id = e.ngo_id and o.owner_id = $1)
           order by e.starts_at, e.id limit 300`,
          [userId],
        )
      ).rows,
  );

export const publicNgo = cache((id: string) =>
  asVisitor(async (client) => (await client.query<PublicNgo>("select * from public.public_ngo($1)", [id])).rows[0]),
);

// The ngos table shows a person their own NGO, and an admin every NGO that applied.
export const eventsOf = async (client: PoolClient, where: "e.ngo_id = $1" | "n.owner_id = $1", value: string) =>
  (
    await client.query<EventSummary>(
      // shortcut: the newest 100 of one NGO, add pages when an NGO has more
      `select ${summary} from public.events e join public.ngos n on n.id = e.ngo_id where ${where} order by e.starts_at desc limit 100`,
      [value],
    )
  ).rows;

export const waitingEvents = async (client: PoolClient) =>
  (
    await client.query<EventSummary>(
      `select ${summary} from public.events e join public.ngos n on n.id = e.ngo_id
       where e.status = 'submitted' and n.status = 'verified' order by e.sent_at limit 100`,
    )
  ).rows;

/** With the private part. Row Level Security leaves it out for anyone but the NGO and admins. */
export async function privateEvent(client: PoolClient, id: string) {
  const { rows } = await client.query<PrivateEvent>(
    `select ${full}, n.owner_id, p.coordinator_name, p.coordinator_phone, p.meeting_url
     from public.events e join public.ngos n on n.id = e.ngo_id join public.event_private p on p.event_id = e.id where e.id = $1`,
    [id],
  );
  return rows[0];
}

export async function myEvent(userId: string, id: string) {
  if (!isId(id)) return undefined;
  const event = await asUser(userId, (client) => privateEvent(client, id));
  // An admin can read events of other NGOs, but not here.
  return event?.owner_id === userId ? event : undefined;
}

export const canEdit = (event: Event) =>
  event.status === "draft" || event.status === "submitted" || (event.status === "published" && event.starts_at > new Date());
