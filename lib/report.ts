// Shared by the pages, the server actions and the tests. The database repeats the rules that matter.

/** Most urgent first. The first three always reach an admin at once. */
export const reportKinds = {
  child_safety: "A child is or was at risk",
  harassment: "Harassment or violence",
  unsafe: "Unsafe place or work",
  money: "Someone asked for money",
  discrimination: "Discrimination",
  fake: "Fake event, NGO or details",
  attendance: "My attendance or hours are wrong",
  other: "Something else",
} as const;
export type ReportKind = keyof typeof reportKinds;

const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const pages = [
  "events",
  `events/${uuid}`,
  "my-events",
  "my-hours",
  "account/volunteer",
  `report(?:\\?(?:event|ngo|volunteer)=${uuid}(?:&kind=attendance)?)?`,
  "ngo(?:/(?:details|contact|documents|events))?",
  `ngo/events/new(?:\\?copy=${uuid})?`,
  `ngo/events/${uuid}(?:/(?:edit|attendance|volunteers|print))?`,
  "admin(?:/reports)?",
  `admin/(?:events|ngos)/${uuid}`,
];
const allowed = new RegExp(`^/(?:${pages.join("|")})$`);

/** Where to go after login. Only our own pages, never an address someone else put in a link. Each page still checks who may see it. */
export function safeNext(value: unknown) {
  if (typeof value !== "string" || value.includes("\n")) return "/account";
  return [value, value.split("?")[0]!].find((path) => allowed.test(path)) ?? "/account";
}

/** A login or sign-up address that remembers where the person wanted to go. */
export const withNext = (page: string, next: string) => (next === "/account" ? page : `${page}${page.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}`);
