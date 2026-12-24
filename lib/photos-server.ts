import "server-only";
import { cache } from "react";
import type { PoolClient } from "pg";
import { asUser } from "./db";

export type Photo = { id: string; state: "private" | "asked" | "public" | "hidden"; answer: string | null };
export type PhotoToCheck = Photo & { event_id: string; event_title: string; ngo_name: string };

/** The photos of one event that this person may see. Row Level Security decides; "" is a visitor. */
export const photosOf = (userId: string, eventId: string) =>
  asUser(userId, async (client) => (await client.query<Photo>("select id, state, answer from public.photos where event_id = $1 order by created_at, id", [eventId])).rows);

/** Public photos of the last events of an NGO. */
export const ngoPhotos = cache((ngoId: string) =>
  asUser(
    "",
    async (client) =>
      (
        await client.query<{ id: string; event_id: string }>(
          `select p.id, p.event_id from public.photos p join public.events e on e.id = p.event_id
           where e.ngo_id = $1 and p.state = 'public' order by e.starts_at desc, p.created_at limit 8`,
          [ngoId],
        )
      ).rows,
  ),
);

/** For the admin: what an NGO wants public, and what someone wants gone, which comes first. */
export const photosToCheck = async (client: PoolClient) =>
  (
    await client.query<PhotoToCheck>(
      `select p.id, p.state, p.answer, p.event_id, e.title as event_title, n.legal_name as ngo_name
       from public.photos p join public.events e on e.id = p.event_id join public.ngos n on n.id = e.ngo_id
       where p.state in ('asked', 'hidden') order by p.state = 'hidden' desc, p.created_at limit 60`,
    )
  ).rows;

/** The photo itself. One that someone wants gone opens for admins only, not even for its NGO. */
export const openPhoto = (userId: string, id: string, small: boolean) =>
  asUser(
    userId,
    async (client) =>
      (
        await client.query<{ data: Buffer<ArrayBuffer> }>(
          `select ${small ? "small" : "data"} as data from public.photos where id = $1 and (state <> 'hidden' or public.is_admin())`,
          [id],
        )
      ).rows[0],
  );
