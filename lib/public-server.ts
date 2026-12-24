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

export type NgoSummary = { id: string; legal_name: string; state: string; causes: string[]; coming: number; past: number; logo: string | null; cover: string | null };
/** Checked NGOs, those with coming events first. One more than a page, to know if there is a next one. */
export const publicNgos = (page = 1, size = 24) =>
  asUser("", async (client) => {
    const { rows } = await client.query<NgoSummary>(
      `select n.*, (select p.id from public.pictures p where p.ngo_id = n.id and p.kind = 'logo' and p.state = 'live') as logo,
         (select p.id from public.pictures p where p.ngo_id = n.id and p.kind = 'cover' and p.state = 'live') as cover
       from public.public_ngos($1, $2) with ordinality as n(id, legal_name, state, causes, coming, past, place) order by n.place`,
      [size + 1, (page - 1) * size],
    );
    return { ngos: rows.slice(0, size), more: rows.length > size };
  });
