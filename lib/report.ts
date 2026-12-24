// Shared by the pages, the server actions and the tests. The database repeats the rules that matter.

/** Most urgent first. The first three always reach an admin at once. */
export const reportKinds = {
  child_safety: "A child is or was at risk",
  harassment: "Harassment or violence",
  unsafe: "Unsafe place or work",
  photo: "This photo should not be here",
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
  "ngo/pictures",
  `report(?:\\?(?:event|ngo|volunteer|photo)=${uuid}(?:&kind=attendance)?)?`,
  "ngo(?:/(?:details|contact|documents|events))?",
  `ngo/events/new(?:\\?copy=${uuid})?`,
  `ngo/events/${uuid}(?:/(?:edit|attendance|volunteers|print|photos))?`,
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

/** One home has a whole /64 of IPv6 addresses, so only the first four groups count. */
export function homeOf(address: string) {
  if (!address.includes(":")) return address;
  const [head = "", tail] = address.toLowerCase().split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail === undefined ? [] : tail.split(":").filter(Boolean);
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
