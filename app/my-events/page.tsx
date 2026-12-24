import type { Metadata } from "next";
import Link from "next/link";
import { LeaveButton } from "@/components/leave-button";
import { NoEvent } from "@/components/next-event";
import { PageHead, pill } from "@/components/page-head";
import { EventPicture } from "@/components/picture";
import { Standing } from "@/components/standing";
import { dateBlock, formatTimes } from "@/lib/event";
import { publicEvent } from "@/lib/event-server";
import { requireUser } from "@/lib/session";
import { isActive } from "@/lib/volunteer";
import { myEvents, type MyEvent } from "@/lib/volunteer-server";

export const metadata: Metadata = { title: "My events" };

type Look = { picture: string | null; cause: string } | undefined;

function Row({ event, look, large }: { event: MyEvent; look?: Look; /** For what is still to come. */ large?: boolean }) {
  const [day, month] = dateBlock(event.starts_at);
  const title = large ? "text-2xl leading-tight tracking-tighter sm:text-3xl" : "text-xl leading-tight tracking-tight";
  return (
    <li className={`group relative flex min-w-0 ${large ? "flex-col overflow-hidden rounded-4xl bg-surface sm:flex-row" : "gap-5 border-t border-steel py-6 last:border-b sm:gap-8"}`}>
      {large ? (
        <div className="relative min-h-44 shrink-0 overflow-hidden bg-subtle sm:min-h-60 sm:w-2/5">
          <EventPicture id={look?.picture} cause={look?.cause ?? ""} />
          <p className="absolute bottom-4 left-4 rounded-3xl bg-surface px-4 py-2.5 text-5xl leading-none font-bold tracking-tighter whitespace-nowrap">
            {day} <span className="text-xl font-semibold tracking-tight">{month}</span>
          </p>
        </div>
      ) : (
        <p className="w-14 shrink-0 text-4xl leading-none font-bold tracking-tighter sm:w-24 sm:text-5xl">
          {day}
          <span className="mt-1 block text-lg font-semibold tracking-tight">{month}</span>
        </p>
      )}
      <div className={`min-w-0 flex-1 ${large ? "self-center p-6 sm:p-8" : ""}`}>
        <h3 className={`${title} wrap-anywhere`}>
          {event.state === "hidden" ? (
            event.title
          ) : (
            <Link href={`/events/${event.id}`} className="underline-offset-4 after:absolute after:inset-0 after:rounded-4xl group-hover:underline">
              {event.title}
            </Link>
          )}
        </h3>
        <p className="mt-2 mb-4 wrap-anywhere text-muted">
          {event.ngo_name}. {formatTimes(event.starts_at, event.ends_at)}
          {event.state === "on" && `. ${event.city ?? "Online"}`}.
        </p>
        <Standing event={event} />
        {/* The event's own page is hidden, so this is the only place to leave it. */}
        {event.state === "hidden" && isActive(event.status) && event.starts_at > new Date() && (
          <div className="mt-2">
            <LeaveButton id={event.id} confirmed={event.status === "confirmed"} />
          </div>
        )}
      </div>
    </li>
  );
}

export default async function MyEventsPage() {
  const user = await requireUser();
  const events = await myEvents(user.id);
  const now = new Date();
  const coming = events.filter((event) => event.ends_at > now && isActive(event.status)).reverse();
  const rest = events.filter((event) => !coming.includes(event));
  // What everyone can see of each event has its picture.
  const looks = await Promise.all(coming.map((event) => publicEvent(event.id)));
  return (
    <PageHead
      title="My events"
      aside={
        <Link href="/my-hours" className={pill}>
          Your hours and certificates
        </Link>
      }
    >
      {coming.length ? (
        <section>
          <h2 className="text-4xl leading-none tracking-tighter sm:text-5xl">Coming up</h2>
          <ul className="mt-6 space-y-4 sm:mt-8 sm:space-y-5">
            {coming.map((event, i) => (
              <Row key={event.id} event={event} look={looks[i]} large />
            ))}
          </ul>
        </section>
      ) : (
        <NoEvent />
      )}
      {rest.length > 0 && (
        <section className="mt-14 sm:mt-20">
          <h2 className="text-4xl leading-none tracking-tighter sm:text-5xl">Past events, and events you left</h2>
          <ul className="mt-6 sm:mt-8">
            {rest.map((event) => (
              <Row key={event.id} event={event} />
            ))}
          </ul>
        </section>
      )}
    </PageHead>
  );
}
