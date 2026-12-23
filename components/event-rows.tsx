import Link from "next/link";
import { dateBlock, formatTimes } from "@/lib/event";
import type { EventSummary, Work } from "@/lib/event-server";
import { EventStatus } from "./event-status";
import { WorkToDo } from "./work-to-do";

/** For NGOs and admins, who need the status. Visitors see <EventCards>. */
type Props = { events: EventSummary[]; base: "/ngo/events" | "/admin/events"; /** What waits for the NGO, by event. */ work?: Map<string, Work> };

export function EventRows({ events, base, work }: Props) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {events.map((event) => {
        const [day, month] = dateBlock(event.starts_at);
        return (
          <li key={event.id} className="relative flex gap-4 px-4 py-4 hover:bg-subtle sm:gap-6 sm:px-6">
            <div className="flex w-14 shrink-0 flex-col items-center self-start rounded-lg bg-primary-tint py-2 text-primary">
              <span className="text-2xl leading-none font-bold">{day}</span>
              <span className="mt-1 leading-none font-medium">{month}</span>
            </div>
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
          </li>
        );
      })}
    </ul>
  );
}
