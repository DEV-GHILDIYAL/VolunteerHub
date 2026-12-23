// The file format is RFC 5545. Shared with the tests.
type Entry = { id: string; title: string; starts_at: Date; ends_at: Date; venue: string | null; city: string | null; ngo_name: string; version: number };

const stamp = (moment: Date) => moment.toISOString().replace(/[-:]|\.\d+/g, "");
const typed = (value: string) => value.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Lines are 75 bytes at most, and a letter is never cut in two. */
function fold(line: string) {
  const parts = [""];
  for (const letter of line) {
    if (Buffer.byteLength(parts.at(-1) + letter) > 74) parts.push("");
    parts[parts.length - 1] += letter;
  }
  return parts.join("\r\n ");
}

export function calendarFile(event: Entry, url: string, now = new Date()) {
  return `${[
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VolunteerHub//EN",
    "BEGIN:VEVENT",
    `UID:${event.id}@volunteerhub`,
    `SEQUENCE:${event.version}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(event.starts_at)}`,
    `DTEND:${stamp(event.ends_at)}`,
    `SUMMARY:${typed(event.title)}`,
    `LOCATION:${typed([event.venue, event.city].filter(Boolean).join(", ") || "Online")}`,
    `DESCRIPTION:${typed(`By ${event.ngo_name}. Look at the page again before you go, because this copy does not change by itself: ${url}`)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n")}\r\n`;
}
