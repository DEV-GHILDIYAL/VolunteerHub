import "server-only";
import { asUser } from "./db";

/** How many events of an NGO visitors could join: over, and still to start. Read as a visitor, so hidden and cancelled ones do not count. */
export const eventCounts = (ngoId: string) =>
  asUser(
    "",
    async (client) =>
      (
        await client.query<{ past: number; coming: number }>(
          `select count(*) filter (where ends_at <= now())::int as past, count(*) filter (where starts_at > now())::int as coming
           from public.events where ngo_id = $1 and status = 'published'`,
          [ngoId],
        )
      ).rows[0]!,
  );

/** The last five that are over. */
export const pastEvents = (ngoId: string) =>
  asUser(
    "",
    async (client) =>
      (
        await client.query<{ id: string; title: string; starts_at: Date; city: string | null }>(
          `select id, title, starts_at, city from public.events where ngo_id = $1 and status = 'published' and ends_at <= now()
           order by starts_at desc limit 5`,
          [ngoId],
        )
      ).rows,
  );
