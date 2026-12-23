import Link from "next/link";
import { dateBlock, formatTimes, placesLeft } from "@/lib/event";
import type { EventSummary } from "@/lib/event-server";
import { EventPicture, NgoLogo } from "./picture";

export function EventCards({ events, three }: { events: (EventSummary & { why?: string })[]; three?: boolean }) {
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 sm:gap-5 ${three ? "lg:grid-cols-3" : ""}`}>
      {events.map((event) => {
        const [day, month] = dateBlock(event.starts_at);
        return (
          <li key={event.id} className="group relative flex min-w-0 flex-col overflow-hidden rounded-3xl bg-surface">
            <div className="relative aspect-2/1 overflow-hidden bg-subtle">
              <EventPicture id={event.picture} cause={event.cause} />
              <p className="absolute bottom-3 left-3 rounded-2xl bg-surface px-3.5 py-2 text-4xl leading-none font-bold tracking-tighter whitespace-nowrap">
                {day} <span className="text-lg font-semibold tracking-tight">{month}</span>
              </p>
              <span className="absolute top-3 left-3 rounded-full bg-surface px-3 py-1 text-sm font-semibold">{event.cause}</span>
            </div>
            <div className="flex flex-1 flex-col p-5 sm:p-6">
              {/* The link covers the whole card. */}
              <Link
                href={`/events/${event.id}`}
                className="text-2xl leading-tight font-bold tracking-tight break-words underline-offset-4 after:absolute after:inset-0 after:rounded-3xl group-hover:underline"
              >
                {event.title}
              </Link>
              <p className="mt-2 break-words text-muted">
                {formatTimes(event.starts_at, event.ends_at)}. {event.city ?? "Online"}.
              </p>
              <p className="mt-1 font-semibold">{event.why || placesLeft(event)}</p>
              <p className="mt-auto flex items-center gap-2.5 pt-5">
                <NgoLogo id={event.logo} name={event.ngo_name} />
                <span className="min-w-0 leading-tight font-medium break-words">{event.ngo_name}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
