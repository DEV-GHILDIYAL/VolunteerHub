import Link from "next/link";
import { dateBlock, formatTimes, placesLeft } from "@/lib/event";
import type { EventSummary } from "@/lib/event-server";

export function EventCards({ events, three }: { events: (EventSummary & { why?: string })[]; three?: boolean }) {
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 ${three ? "lg:grid-cols-3" : ""}`}>
      {events.map((event) => {
        const [day, month] = dateBlock(event.starts_at);
        return (
          <li key={event.id} className="relative flex min-w-0 flex-col rounded-3xl bg-surface p-6 hover:bg-subtle">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <p className="text-6xl leading-none whitespace-nowrap font-bold tracking-tighter">
                {day} <span className="text-xl font-semibold tracking-tight">{month}</span>
              </p>
              <span className="rounded-full bg-primary-tint px-3 py-1 text-sm font-semibold">{event.cause}</span>
            </div>
            {/* The link covers the whole card. */}
            <Link
              href={`/events/${event.id}`}
              className="mt-8 text-2xl leading-tight font-bold tracking-tight break-words underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline"
            >
              {event.title}
            </Link>
            <p className="mt-2 break-words">{event.ngo_name}</p>
            <p className="break-words text-muted">
              {formatTimes(event.starts_at, event.ends_at)}. {event.city ?? "Online"}.
            </p>
            <p className="mt-auto pt-5 font-semibold">{event.why || placesLeft(event)}</p>
          </li>
        );
      })}
    </ul>
  );
}
