import Link from "next/link";
import { dateBlock, formatTimes } from "@/lib/event";
import type { EventSummary, Work } from "@/lib/event-server";
import { EventStatus } from "./event-status";
import { EventPicture } from "./picture";
import { WorkToDo } from "./work-to-do";

/** For NGOs and admins, who need the status. Visitors see <EventCards>. */
type Props = { events: EventSummary[]; base: "/ngo/events" | "/admin/events"; /** What waits for the NGO, by event. */ work?: Map<string, Work> };

export function EventRows({ events, base, work }: Props) {
  return (
    <ul className="divide-y divide-line rounded-3xl bg-surface">
      {events.map((event) => {
        const [day, month] = dateBlock(event.starts_at);
        return (
          <li key={event.id} className="relative flex gap-4 px-5 py-5 first:rounded-t-3xl last:rounded-b-3xl hover:bg-subtle sm:gap-6 sm:px-6">
            <p className="w-14 shrink-0 text-center text-4xl leading-none font-bold tracking-tighter">
              {day}
              <span className="mt-1 block text-lg font-semibold tracking-tight">{month}</span>
            </p>
            <div className="min-w-0 flex-1">
              {/* The link covers the whole row. */}
              <Link
                href={`${base}/${event.id}`}
                className="text-lg font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:text-primary hover:underline sm:text-xl"
              >
                {event.title}
              </Link>
              <p className="mt-0.5 break-words">{event.ngo_name}</p>
              <p className="mt-0.5 break-words text-muted">
                {formatTimes(event.starts_at, event.ends_at)}. {event.city ?? "Online"}. {event.cause}
              </p>
              <p className="mt-1.5">
                <EventStatus event={event} />
              </p>
              {work && <WorkToDo event={event} work={work.get(event.id)} />}
            </div>
            <div className="relative hidden aspect-3/2 w-40 shrink-0 self-start overflow-hidden rounded-2xl bg-subtle sm:block">
              <EventPicture id={event.picture} cause={event.cause} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
