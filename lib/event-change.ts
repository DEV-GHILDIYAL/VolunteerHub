import { formatMoment, modes } from "./event";
import type { PrivateEvent } from "./event-server";

const changeable = {
  title: "Title", description: "About the event", work: "What volunteers will do", starts_at: "Start", ends_at: "End", closes_at: "Last time to join",
  mode: "In person or online", venue: "Place", city: "City or town", state: "State", pin: "PIN code", map_url: "Map link", meeting_url: "Meeting link",
  risks: "Risks", first_aid: "First aid", women_facilities: "Facilities for women", bring: "What to bring", provided: "What the NGO provides",
  accessibility: "Access for disabled people", questions: "Questions to volunteers",
} as const;

/** Every part that is not the same, with the words of `shown`. */
export function differences(shown: PrivateEvent, other: PrivateEvent) {
  const words = (one: PrivateEvent, field: keyof typeof changeable) => {
    const value = one[field];
    if (Array.isArray(value)) return value.join("\n") || null;
    return value instanceof Date ? formatMoment(value) : field === "mode" ? modes[one.mode] : value;
  };
  return (Object.keys(changeable) as (keyof typeof changeable)[])
    .filter((field) => words(shown, field) !== words(other, field))
    .map((field) => [changeable[field], words(shown, field)] as [string, string | null]);
}
