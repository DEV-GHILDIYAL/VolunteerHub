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
const pages = new RegExp(`^/(?:events/${uuid}|report(?:\\?(?:event|ngo)=${uuid})?)$`);

/** Where to go after login. Only our own pages, never an address someone else put in a link. */
export const safeNext = (value: unknown) => (typeof value === "string" && !value.includes("\n") && pages.test(value) ? value : "/account");
