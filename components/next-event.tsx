import { ArrowRight, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import { dateBlock, formatTimes } from "@/lib/event";
import type { MyEvent } from "@/lib/volunteer-server";
import { EventPicture } from "./picture";
import { Standing } from "./standing";

type Look = { picture: string | null; cause: string } | undefined;

/** The one event to be ready for. The picture grows with the room there is. */
export function NextEvent({ event, look }: { event: MyEvent; look: Look }) {
  const [day, month] = dateBlock(event.starts_at);
  return (
    <section className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-4xl bg-surface">
      <div className="relative min-h-52 flex-1 overflow-hidden bg-subtle sm:min-h-64">
        <EventPicture id={look?.picture} cause={look?.cause ?? ""} large />
        <h2 className="absolute top-4 left-4 rounded-full bg-surface px-4 py-1.5 font-semibold sm:top-5 sm:left-5">Your next event</h2>
        <p className="absolute bottom-4 left-4 rounded-3xl bg-surface px-5 py-3 text-6xl leading-none font-bold tracking-tighter whitespace-nowrap sm:bottom-5 sm:left-5 sm:text-7xl">
          {day} <span className="text-2xl font-semibold tracking-tight">{month}</span>
        </p>
      </div>
      <div className="p-6 sm:p-8">
        <Link
          href={`/events/${event.id}`}
          className="block text-3xl leading-tight font-bold tracking-tighter wrap-anywhere underline-offset-4 after:absolute after:inset-0 after:rounded-4xl group-hover:underline sm:text-4xl"
        >
          {event.title}
        </Link>
        <p className="mt-2 text-lg wrap-anywhere text-muted">{event.ngo_name}</p>
        <div className="mt-5 mb-5 space-y-2 text-lg font-medium">
          <p className="flex gap-2.5">
            <Clock className="mt-1 size-5 shrink-0" aria-hidden="true" /> {formatTimes(event.starts_at, event.ends_at)}
          </p>
          <p className="flex min-w-0 gap-2.5">
            <MapPin className="mt-1 size-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">{event.mode === "online" ? "Online" : [event.venue, event.city].filter(Boolean).join(", ")}</span>
          </p>
        </div>
        <Standing event={event} />
      </div>
    </section>
  );
}

/** Where the next event would stand. `waiting` is the number of events that have not answered this person yet. */
export function NoEvent({ waiting = 0 }: { waiting?: number }) {
  const asked = waiting > 0;
  return (
    <section className="ngo-glow on-dark flex h-full min-w-0 flex-col items-start rounded-4xl p-7 text-on-primary sm:min-h-96 sm:p-10">
      <h2 className="max-w-lg text-4xl leading-none tracking-tighter sm:text-6xl">{asked ? "No place confirmed yet." : "Nothing planned right now."}</h2>
      <p className="mt-5 max-w-sm text-lg text-on-primary-muted">
        {asked ? `You asked to join ${waiting === 1 ? "1 event" : `${waiting} events`}. We email you when you have a place.` : "Pick a cause, a city and a day. A few hours already help."}
      </p>
      <div className="mt-10 flex flex-wrap gap-3 sm:mt-auto sm:pt-10">
        <Link href={asked ? "/my-events" : "/events"} className="inline-flex min-h-14 items-center gap-3 rounded-full bg-surface px-6 text-lg font-semibold text-ink hover:bg-subtle">
          {asked ? "See where you stand" : "Find an event"}
          <ArrowRight className="size-5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
