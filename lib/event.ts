// Shared by the pages, the server actions and the tests. The database repeats the rules that matter.
import { causes, choice, InputError, needed, phone, skills, states, text } from "./ngo";

export const languages = [
  "Assamese", "Bengali", "English", "Gujarati", "Hindi", "Kannada", "Konkani", "Malayalam", "Marathi", "Nepali", "Odia", "Punjabi",
  "Tamil", "Telugu", "Urdu",
] as const;
export const modes = { in_person: "In person", online: "Online" } as const;
export const joinTypes = {
  instant: "Straight away, until the places are full",
  approval: "After the NGO accepts them",
} as const;

export const eventDecisions = {
  approved: "Approve",
  returned: "Return to the NGO",
  suspended: "Hide the event",
  reinstated: "Show it again",
} as const;
export type EventDecision = keyof typeof eventDecisions;
export type EventStatus = "draft" | "submitted" | "published" | "cancelled" | "suspended";

const keysOf = <T extends object>(value: T) => Object.keys(value) as (keyof T & string)[];
const HOUR = 3600_000;
/** With the hour before and after it stays under a day, so a clock time on the attendance list means one moment only. */
export const MAX_HOURS = 20;

/** Forms use India's time; the database keeps the exact moment. */
export function fromIndia(value: string, label: string) {
  const moment = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? new Date(`${value}:00+05:30`) : undefined;
  if (!moment || Number.isNaN(moment.getTime()) || toIndia(moment) !== value) throw new InputError(`${label} is not a real date and time.`);
  return moment;
}
export const toIndia = (moment: Date) => moment.toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16).replace(" ", "T");

function link(value: string, message: string, allowed: (url: URL) => boolean = () => true) {
  const url = URL.parse(value);
  if (url?.protocol !== "https:" || url.username || url.password || url.href.length > 1000 || !allowed(url)) throw new InputError(message);
  return url.href;
}

const isGoogleMap = ({ hostname, pathname, port }: URL) =>
  !port &&
  (hostname === "maps.app.goo.gl" ||
    (/^maps\.google\.(com|co\.in)$/.test(hostname) && pathname === "/") ||
    (/^(www\.|maps\.)?google\.(com|co\.in)$/.test(hostname) && /^\/maps(\/|$)/.test(pathname)) ||
    (hostname === "goo.gl" && pathname.startsWith("/maps/")));

function whole(data: FormData, name: string, label: string, min: number, max: number) {
  const value = needed(data, name, label, 10);
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new InputError(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return Number(value);
}

function long(data: FormData, name: string, label: string) {
  const value = needed(data, name, label, 3000, { lines: true });
  if (value.length < 50) throw new InputError(`${label} needs at least 50 characters, so people know what they are joining.`);
  return value;
}

/** "K.Ramesh" and "St.Mary's" get the space they need, so that no email program takes them for an address. */
const spaced = (value: string) =>
  value
    .replace(/[．。｡]/g, ".")
    .replace(/(?<![\p{L}\p{N}\p{M}-])(dr|mr|mrs|ms|st|smt|sri|shri|prof|no|er|adv|fr|sr|pt|md|capt|col|lt|gen|डॉ|श्री)\.(?=\p{L})/giu, "$1. ")
    .replace(/(?<![\p{L}\p{N}\p{M}-])((?:\p{L}\.)*\p{L})\.(?=[\p{L}\p{M}]{2})/gu, "$1. ");
/** The title and the coordinator's name are read before anyone checks them. New endings appear all the time, so any two words with a dot between them count. */
const hasAddress = (value: string) => /@|:\/|[\p{L}\p{N}\p{M}]\.[\p{L}\p{M}]{2,}|\d+(\.\d+){3}/iu.test(value.normalize("NFKC"));

type Before = { starts_at: Date; closes_at: Date } & Partial<{ ends_at: Date; title: string; coordinator_name: string; questions: string[] }>;

/** What nobody may ask a volunteer. An admin reads the questions of a new NGO too. */
const forbidden = [
  /\ba+dh+a+r/, /\buid(ai)? (number|no|card)\b/, /\bpan (card|number|id)\b|\byour pan no\b|\bpan no$|\bp a n\b/,
  /\bpassport (number|no|copy|details)\b/, /\bvoter (id|card|number)\b|\bepic (number|no)\b/, /\b(licen[cs]e|dl|id card|identity card|govt id|government id|ration card) (number|no)\b/,
  /\bcastes?\b|\bjaa?ti\b|\breligions?\b/, /\b(your|family|household|monthly|annual|yearly) (\w+ )?(income|salary)\b/,
  /\bbank (account|details)\b|\b(account|ac|a c) (number|no)\b|\bifsc\b|\bupi\b|\botp\b/, /\b(your|share|send|tell|give) (\w+ ){0,2}passwords?\b/, /आधार|जाति|धर्म/,
];
/** Without the signs that people put between the letters. */
const plain = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
function parseQuestions(data: FormData, before: string[] = []) {
  const all = [0, 1, 2].map((i) => text(data, `question-${i}`, `Question ${i + 1}`, 150, { optional: true })).filter((one) => one !== null);
  for (const one of all) {
    if (before.includes(one)) continue;
    const which = `“${one}”`;
    if (one.length < 5) throw new InputError(`Write the question in full: ${which}`);
    if (hasAddress(spaced(one))) throw new InputError(`A question cannot have a web address or an email address: ${which}`);
    if (forbidden.some((words) => words.test(plain(one)))) throw new InputError(`You cannot ask ${which}. Never ask for ID numbers, caste, religion, income, bank details or passwords.`);
  }
  if (new Set(all).size !== all.length) throw new InputError("You ask the same question twice.");
  return all;
}

/** For an event that exists, `before` is what the form showed. What nobody touched is not checked again, because the rules were different once. */
export function parseEvent(data: FormData, now = new Date(), before?: Before) {
  const typed = needed(data, "title", "Title", 100);
  const title = typed === before?.title ? typed : spaced(typed);
  if (title !== before?.title && hasAddress(title)) throw new InputError("Title cannot have a web address or an email address. After a full stop, leave a space.");
  if (title.length > 100) throw new InputError("Title can have 100 characters at most.");
  if (title.length < 10) throw new InputError("Title needs at least 10 characters.");
  const mode = choice(data.get("mode"), keysOf(modes), "Choose where the event is.");
  const starts = fromIndia(needed(data, "starts_at", "Start", 16), "Start");
  const ends = fromIndia(needed(data, "ends_at", "End", 16), "End");
  const closing = text(data, "closes_at", "Last time to join", 16, { optional: true });
  // One that nobody touched moves with the start.
  const kept = before && closing === toIndia(before.closes_at);
  const closes = kept
    ? new Date(before.closes_at.getTime() + starts.getTime() - before.starts_at.getTime())
    : closing
      ? fromIndia(closing, "Last time to join")
      : new Date(starts.getTime() - 2 * HOUR);
  if (starts <= now) throw new InputError("Start must be in the future.");
  if (starts.getTime() > now.getTime() + 366 * 24 * HOUR) throw new InputError("Start can be one year from now at most.");
  if (ends <= starts) throw new InputError("End must be after the start.");
  const old = before?.ends_at ? before.ends_at.getTime() - before.starts_at.getTime() : 0;
  if (ends.getTime() - starts.getTime() > Math.max(old, MAX_HOURS * HOUR)) throw new InputError(`An event can last ${MAX_HOURS} hours at most. Make one event for each day.`);
  if (closes > starts) throw new InputError("Last time to join cannot be after the start.");
  // Later it may be in the past: an NGO can close joining now, or correct a phone number after it has closed.
  if (closes <= now && !(before && closing)) {
    throw new InputError(closing ? "Last time to join must be in the future." : "The event starts in less than 2 hours. Fill in the last time to join.");
  }
  const spoken = [...new Set(data.getAll("languages"))].map((value) => choice(value, languages, "Choose languages from the list."));
  if (spoken.length > 5) throw new InputError("Choose 5 languages at most.");

  const useful = [...new Set(data.getAll("skills"))].map((value) => choice(value, skills, "Choose skills from the list."));
  if (useful.length > 5) throw new InputError("Choose 5 skills at most.");

  const short = (name: string, label: string, optional = false) => text(data, name, label, 500, { lines: true, optional });
  const inPerson = mode === "in_person";
  // A new NGO can change the name without a check, and volunteers read it at once.
  const name = needed(data, "coordinator_name", "Coordinator’s name", 80);
  const coordinator = name === before?.coordinator_name ? name : spaced(name).slice(0, 80);
  if (coordinator !== before?.coordinator_name && (/[^\p{L}\p{M}\s.,&()’‘'-]/u.test(coordinator) || hasAddress(coordinator))) {
    throw new InputError("Coordinator’s name cannot have numbers, signs or a web address. After a full stop, leave a space.");
  }
  const pin = inPerson ? needed(data, "pin", "PIN code", 10).replace(/\s/g, "") : null;
  if (pin && !/^[1-9]\d{5}$/.test(pin)) throw new InputError("Enter a PIN code with 6 digits.");
  const map = inPerson ? text(data, "map_url", "Map link", 1000, { optional: true }) : null;

  return {
    title,
    cause: choice(data.get("cause"), causes, "Choose a cause."),
    description: long(data, "description", "About the event"),
    work: long(data, "work", "What volunteers will do"),
    starts_at: starts,
    ends_at: ends,
    closes_at: closes,
    mode,
    venue: inPerson ? needed(data, "venue", "Place", 200) : null,
    city: inPerson ? needed(data, "city", "City or town", 60) : null,
    state: inPerson ? choice(data.get("state"), states, "Choose the state.") : null,
    pin,
    map_url: map && link(map, "Paste a Google Maps link that starts with https://.", isGoogleMap),
    capacity: whole(data, "capacity", "Number of volunteers", 1, 1000),
    join_type: choice(data.get("join_type"), keysOf(joinTypes), "Choose how volunteers get a place."),
    minimum_age: whole(data, "minimum_age", "Minimum age", 18, 80),
    risks: inPerson ? short("risks", "Risks") : null,
    first_aid: inPerson ? short("first_aid", "First aid") : null,
    women_facilities: inPerson ? short("women_facilities", "Facilities for women") : null,
    languages: spoken,
    skills: useful,
    questions: parseQuestions(data, before?.questions),
    bring: short("bring", "What to bring", true),
    provided: short("provided", "What you provide", true),
    accessibility: short("accessibility", "Access for disabled people", true),
    coordinator_name: coordinator,
    coordinator_phone: phone(data, "coordinator_phone", "Coordinator’s phone number"),
    meeting_url: inPerson ? null : link(needed(data, "meeting_url", "Meeting link", 1000), "Enter a meeting link that starts with https://."),
  };
}

const show = (moment: Date, options: Intl.DateTimeFormatOptions) => moment.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });
const day = (moment: Date) => show(moment, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = (moment: Date) => show(moment, { hour: "numeric", minute: "2-digit" });

export const formatMoment = (moment: Date) => `${day(moment)}, ${time(moment)}`;
export const formatWhen = (starts: Date, ends: Date) =>
  `${formatMoment(starts)} to ${day(starts) === day(ends) ? time(ends) : formatMoment(ends)}`;
/** The two parts of the date block in lists. */
export const dateBlock = (moment: Date) => [show(moment, { day: "numeric" }), show(moment, { month: "short" })] as const;
export const formatTimes = (starts: Date, ends: Date) => `${show(starts, { weekday: "short" })}, ${time(starts)} to ${day(starts) === day(ends) ? "" : `${show(ends, { weekday: "short" })}, `}${time(ends)}`;
/** Without the year, for something that happened in the last days. */
export const formatRecent = (moment: Date) => `${show(moment, { day: "numeric", month: "long" })}, ${time(moment)}`;

// Old and new names, because people use both.
const cityNames = [
  ["delhi", "new delhi"],
  ["panaji", "panjim"], ["margao", "madgaon"], ["bengaluru", "bangalore"], ["mumbai", "bombay"], ["chennai", "madras"], ["kolkata", "calcutta"],
  ["pune", "poona"], ["gurugram", "gurgaon"], ["vadodara", "baroda"], ["thiruvananthapuram", "trivandrum"], ["kochi", "cochin"], ["kozhikode", "calicut"],
  ["mysuru", "mysore"], ["mangaluru", "mangalore"], ["puducherry", "pondicherry"], ["prayagraj", "allahabad"], ["varanasi", "banaras"],
  ["visakhapatnam", "vizag"], ["odisha", "orissa"], ["shimla", "simla"],
] as const;
/** What to look for when someone types a place: their own words, and the other name of the same place. */
export function placeNames(typed: string) {
  // Some people add the state after a comma.
  const first = typed.split(",")[0]!.trim() || typed;
  const plain = first.toLowerCase();
  const pair = cityNames.find((names) => names.some((name) => plain === name));
  return pair ? [...pair] : [first];
}

export type Filters = { cause?: string; city?: string; mode?: string; from?: string; page: number };

/** The address bar can hold anything, so a filter that makes no sense is left out. */
export function parseFilters(query: Record<string, string | string[] | undefined>): Filters {
  const one = (name: string) => (typeof query[name] === "string" ? query[name].trim() : "");
  const from = /^20\d{2}-\d{2}-\d{2}$/.test(one("from")) && !Number.isNaN(Date.parse(one("from"))) ? one("from") : undefined;
  return {
    cause: causes.find((cause) => cause === one("cause")),
    city: one("city").replace(/\p{C}/gu, "").slice(0, 60) || undefined,
    mode: keysOf(modes).find((mode) => mode === one("mode")),
    from,
    page: /^[1-9]\d?$/.test(one("page")) ? Number(one("page")) : 1,
  };
}

export function parseEventReview(data: FormData) {
  return {
    decision: choice(data.get("decision"), keysOf(eventDecisions), "Choose a decision."),
    reason: text(data, "reason", "The reason", 1000, { lines: true, optional: true }),
  };
}

/** Whether a place is free, in the words visitors see. */
export function placesLeft(event: { capacity: number; confirmed_count: number; closes_at: Date }) {
  if (event.closes_at <= new Date()) return "Joining has closed";
  const free = event.capacity - event.confirmed_count;
  return free < 1 ? "Full, waiting list open" : free === 1 ? "1 place left" : `${free} places left`;
}

/** What an NGO still has to do, in words, or nothing. */
export function workLeft(work: { asking: number; unrecorded: number }[]) {
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  const [asking, unrecorded] = [work.reduce((sum, one) => sum + one.asking, 0), work.reduce((sum, one) => sum + one.unrecorded, 0)];
  return [asking && `${people(asking)} ${asking === 1 ? "asks" : "ask"} to join`, unrecorded && `Attendance to finish for ${people(unrecorded)}`].filter(Boolean).join(". ");
}
