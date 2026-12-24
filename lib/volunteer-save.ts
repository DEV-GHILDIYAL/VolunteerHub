import "server-only";
import type { PoolClient } from "pg";
import type { Contacts, Likes } from "./volunteer";

// Row Level Security lets a person write only their own row.

export const saveContactsWith = (client: PoolClient, userId: string, { phone, emergency_name, emergency_phone }: Contacts) =>
  client.query(
    `insert into public.volunteer_private (user_id, phone, emergency_name, emergency_phone) values ($1, $2, $3, $4)
     on conflict (user_id) do update set phone = excluded.phone, emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone`,
    [userId, phone, emergency_name, emergency_phone],
  );

export const saveLikesWith = (client: PoolClient, userId: string, { city, state, causes, languages, skills, days, mode }: Likes) =>
  client.query(
    `insert into public.volunteers (user_id, city, state, causes, languages, skills, days, mode) values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (user_id) do update set city = excluded.city, state = excluded.state, causes = excluded.causes,
       languages = excluded.languages, skills = excluded.skills, days = excluded.days, mode = excluded.mode`,
    [userId, city, state, causes, languages, skills, days, mode],
  );
