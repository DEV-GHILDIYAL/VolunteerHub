import "server-only";
import { cache } from "react";
import { asUser } from "./db";

export type Certificate = {
  name: string;
  /** Hours reached. Empty for the certificate of one event. */
  milestone: 15 | 50 | null;
  title: string | null;
  ngos: string[];
  day: string | null;
  minutes: number;
  issued_at: Date;
  valid: boolean;
  /** These come with migration 0012. The two ids are empty when their page is not public. */
  city?: string | null;
  event_id?: string | null;
  ngo_id?: string | null;
};
export type Given = { rating: number; comment: string | null };
export type HoursRow = {
  id: string;
  name: string;
  status: "attended" | "no_show";
  arrived_at: Date | null;
  left_at: Date | null;
  minutes: number;
  revoked: boolean;
};

export const myMinutes = (userId: string) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<{ total: number }>("select coalesce(sum(minutes), 0)::int as total from public.reward_ledger where user_id = $1", [userId])).rows[0]!.total,
  );
export const myMilestones = (userId: string) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<{ code: string; milestone: number }>("select code, milestone from public.certificates where user_id = $1 and milestone is not null", [userId])).rows,
  );

/** For anyone who has the code, logged in or not. */
export const checkCertificate = cache((code: string) =>
  asUser(
    "",
    async (client) =>
      (
        await client.query<Certificate>(
          "select *, day::text as day from public.check_certificate($1)",
          [code],
        )
      ).rows[0],
  ),
);

export const feedbackOf = (userId: string, eventId: string) =>
  asUser(userId, async (client) => (await client.query<Given>("select * from public.event_feedback($1)", [eventId])).rows);
export const hoursOf = (adminId: string, eventId: string) =>
  asUser(adminId, async (client) => (await client.query<HoursRow>("select * from public.event_hours($1)", [eventId])).rows);
