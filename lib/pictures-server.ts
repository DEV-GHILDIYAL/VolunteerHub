import "server-only";
import type { PoolClient } from "pg";
import { asUser } from "./db";
import type { Picture, WaitingPicture } from "./pictures";

const columns = "p.id, p.kind, p.event_id, p.state, p.reason";

/** Of one event, or the logo and cover of an NGO. Row Level Security shows waiting ones only to the NGO and admins. */
export const picturesOf = async (client: PoolClient, of: { event: string } | { ngo: string }) =>
  (
    await client.query<Picture>(
      `select ${columns} from public.pictures p where ${"event" in of ? "p.event_id = $1" : "p.ngo_id = $1 and p.event_id is null"} order by p.kind, p.created_at desc`,
      ["event" in of ? of.event : of.ngo],
    )
  ).rows;

/** What a visitor sees. */
export const ngoPictures = async (ngo: string) => {
  const all = (await asUser("", (client) => picturesOf(client, { ngo }))).filter(({ state }) => state === "live");
  const one = (kind: string) => all.find((picture) => picture.kind === kind)?.id;
  return { logo: one("logo"), cover: one("cover") };
};

/** Pictures of events that are not online yet are decided together with the event. */
export const waitingPictures = async (client: PoolClient) =>
  (
    await client.query<WaitingPicture>(
      `select ${columns}, p.ngo_id, n.legal_name as ngo_name, e.title as event_title
       from public.pictures p join public.ngos n on n.id = p.ngo_id left join public.events e on e.id = p.event_id
       where p.state = 'waiting' and n.status = 'verified' and (e.id is null or e.status = 'published') order by p.created_at limit 50`,
    )
  ).rows;

/** The picture itself. */
export const openPicture = (userId: string, id: string, small: boolean) =>
  asUser(
    userId,
    async (client) =>
      (await client.query<{ mime: string; data: Buffer<ArrayBuffer> }>(`select mime, ${small ? "small" : "data"} as data from public.pictures where id = $1 and data is not null`, [id])).rows[0],
  );
