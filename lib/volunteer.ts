// Shared by the pages, the server actions and the tests. The database repeats the rules that matter.
import { languages } from "./event";
import { causes, choice, InputError, needed, phone, states } from "./ngo";

export const dayChoices = { any: "Any day", weekday: "Monday to Friday", weekend: "Saturday and Sunday" } as const;
export const modeChoices = { any: "Both", in_person: "In person", online: "Online" } as const;

export type Likes = {
  city: string;
  state: string;
  causes: string[];
  languages: string[];
  days: keyof typeof dayChoices;
  mode: keyof typeof modeChoices;
};
export type Contacts = { phone: string; emergency_name: string; emergency_phone: string };
export type Standing = "pending" | "confirmed" | "waitlisted" | "rejected" | "withdrawn" | "event_cancelled" | "attended" | "no_show";
export const isActive = (status?: Standing) => status === "pending" || status === "confirmed" || status === "waitlisted";

const keysOf = <T extends object>(value: T) => Object.keys(value) as (keyof T & string)[];

function several<T extends string>(data: FormData, name: string, allowed: readonly T[]) {
  const picked = [...new Set(data.getAll(name))].map((value) => choice(value, allowed, `Choose ${name} from the list.`));
  if (picked.length > 5) throw new InputError(`Choose 5 ${name} at most.`);
  return picked;
}

export function parseLikes(data: FormData): Likes {
  return {
    city: needed(data, "city", "City or town", 60),
    state: choice(data.get("state"), states, "Choose your state."),
    causes: several(data, "causes", causes),
    languages: several(data, "languages", languages),
    days: choice(data.get("days"), keysOf(dayChoices), "Choose the days."),
    mode: choice(data.get("mode"), keysOf(modeChoices), "Choose in person, online or both."),
  };
}

/** Whether any of the three is filled in, so that one typed number is not lost without a word. */
export const hasContacts = (data: FormData) => ["phone", "emergency_name", "emergency_phone"].some((name) => String(data.get(name) ?? "").trim());

export function parseContacts(data: FormData): Contacts {
  // Two of the three are phone numbers, so the message says whose is missing.
  needed(data, "phone", "Your phone number", 30);
  const contacts = {
    phone: phone(data, "phone", "Your phone number"),
    emergency_name: needed(data, "emergency_name", "Emergency contact’s name", 80),
    emergency_phone: phone(data, "emergency_phone", "Emergency contact’s phone number"),
  };
  // The last ten digits, so a +91 in front does not hide that they are the same.
  if (contacts.phone.slice(-10) === contacts.emergency_phone.slice(-10)) {
    throw new InputError("The emergency contact needs a different phone number from yours.");
  }
  return contacts;
}

type Fit = { cause: string; city: string | null; state: string | null; mode: "in_person" | "online"; languages: string[]; starts_at: Date };
const same = (a: string | null, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();

/** How well an event fits a person. The points are in section 4 of docs/PLAN.md. */
export function whyItFits(event: Fit, likes: Likes, now = new Date()): { points: number; why: string } {
  if (likes.mode !== "any" && likes.mode !== event.mode) return { points: 0, why: "" };
  const cause = likes.causes.includes(event.cause);
  const online = event.mode === "online";
  const near = online || same(event.city, likes.city);
  const nearby = !near && event.state === likes.state;
  const weekend = ["Sat", "Sun"].includes(event.starts_at.toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }));
  const points =
    (cause ? 35 : 0) +
    (near ? 25 : nearby ? 10 : 0) +
    (likes.days === "any" || (likes.days === "weekend") === weekend ? 15 : 0) +
    (event.languages.some((language) => likes.languages.includes(language)) ? 5 : 0) +
    (event.starts_at.getTime() - now.getTime() < 14 * 24 * 3600_000 ? 5 : 0);
  const place = online ? "online" : near || nearby ? `in ${event.city}` : "";
  const why = [cause && `Matches ${event.cause}`, place].filter(Boolean).join(", ");
  return { points: cause || near || nearby ? points : 0, why: why && why[0]!.toUpperCase() + why.slice(1) };
}
