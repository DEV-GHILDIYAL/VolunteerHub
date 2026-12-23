// Shared by the pages, the server actions and the tests.
import { fromIndia, toIndia } from "./event";

const HOUR = 3600_000;

/** The names on the home page use the same numbers. */
export const milestones = [
  { hours: 5, name: "First Steps", kind: "badge" },
  { hours: 15, name: "15 hours", kind: "certificate" },
  { hours: 30, name: "Deep Roots", kind: "badge" },
  { hours: 50, name: "50 hours", kind: "certificate" },
] as const;

export const ratings = { 5: "Very good", 4: "Good", 3: "Fine", 2: "Not good", 1: "Bad" } as const;

/** The NGO types a clock time like 01:30. The event says which day that is. */
export function momentFor(event: { starts_at: Date; ends_at: Date }, clock: string): Date | undefined {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return undefined;
  const from = event.starts_at.getTime() - HOUR;
  // The minute the event starts or ends in counts as inside it.
  const to = event.ends_at.getTime() + HOUR;
  for (const day of [0, 1, 2]) {
    const moment = fromIndia(`${toIndia(new Date(from + day * 24 * HOUR)).slice(0, 10)}T${clock}`, "Time");
    if (moment.getTime() > from - 60_000 && moment.getTime() <= to) return moment;
  }
  return undefined;
}
export const clockOf = (moment: Date) => toIndia(moment).slice(11);

export function formatHours(minutes: number) {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  const parts = [hours || !rest ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "", rest ? `${rest} minutes` : ""];
  return parts.filter(Boolean).join(" ");
}

/** The code as people read it: ABCD-1234-ABCD-1234. */
export const showCode = (code: string) => code.match(/.{4}/g)!.join("-");
export function readCode(value: string) {
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  return /^[0-9A-F]{16}$/.test(code) ? code : undefined;
}

/** From an hour before the event until 72 hours after it. The database checks the same. */
export const listOpens = (event: { starts_at: Date }) => new Date(event.starts_at.getTime() - HOUR);
export const listCloses = (event: { ends_at: Date; reopened_until?: Date | null }) =>
  new Date(Math.max(event.ends_at.getTime() + 72 * HOUR, event.reopened_until?.getTime() ?? 0));
