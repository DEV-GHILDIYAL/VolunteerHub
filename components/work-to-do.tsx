import Link from "next/link";
import { formatMoment } from "@/lib/event";
import type { EventSummary, Work } from "@/lib/event-server";
import { listCloses } from "@/lib/hours";

// Above the link that covers a whole row.
const link = "relative z-10 inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

/** What the NGO still has to do for one event. */
export function WorkToDo({ event, work }: { event: EventSummary; work?: Work }) {
  const now = new Date();
  if (work?.asking) {
    return (
      <p className="mt-1">
        <Link href={`/ngo/events/${event.id}/volunteers`} className={link}>
          {work.asking === 1 ? "1 person waits" : `${work.asking} people wait`} for your answer
        </Link>
      </p>
    );
  }
  if (work?.unrecorded) {
    return (
      <p className="mt-1">
        <Link href={`/ngo/events/${event.id}/attendance`} className={link}>
          Attendance to finish for {work.unrecorded} {work.unrecorded === 1 ? "person" : "people"}, until {formatMoment(listCloses(event))}
        </Link>
      </p>
    );
  }
  // After the list has closed nobody can say any more that everything is done.
  if (event.status !== "published" || event.ends_at > now || listCloses(event) < now || !event.confirmed_count) return null;
  return <p className="mt-1.5 text-muted">Over, attendance done</p>;
}
