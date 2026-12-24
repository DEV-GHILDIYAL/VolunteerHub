import type { Metadata } from "next";
import Link from "next/link";
import { LeaveButton } from "@/components/leave-button";
import { PageHead, pill } from "@/components/page-head";
import { Standing } from "@/components/standing";
import { dateBlock, formatTimes } from "@/lib/event";
import { requireUser } from "@/lib/session";
import { isActive } from "@/lib/volunteer";
import { myEvents, type MyEvent } from "@/lib/volunteer-server";

export const metadata: Metadata = { title: "My events" };

function Rows({ events }: { events: MyEvent[] }) {
  return (
    <ul className="mt-4 space-y-3">
      {events.map((event) => {
        const [day, month] = dateBlock(event.starts_at);
        return (
          <li key={event.id} className="relative flex gap-5 rounded-3xl bg-surface p-5 sm:gap-8 sm:p-6">
            <p className="w-14 shrink-0 text-center text-4xl leading-none font-bold tracking-tighter">
              {day}
              <span className="mt-1 block text-lg font-semibold tracking-tight">{month}</span>
            </p>
            <div className="min-w-0 flex-1">
              {event.state === "hidden" ? (
                <h3 className="text-xl tracking-tight break-words">{event.title}</h3>
              ) : (
                <h3 className="text-xl tracking-tight break-words">
                  <Link href={`/events/${event.id}`} className="underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline">
                    {event.title}
                  </Link>
                </h3>
              )}
              <p className="mt-0.5 mb-3 break-words text-muted">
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
      })}
    </ul>
  );
}

export default async function MyEventsPage() {
  const user = await requireUser();
  const events = await myEvents(user.id);
  const now = new Date();
  const coming = events.filter((event) => event.ends_at > now && isActive(event.status)).reverse();
  const rest = events.filter((event) => !coming.includes(event));
  return (
    <PageHead
      title="My events"
      aside={
        <Link href="/my-hours" className={pill}>
          Your hours and certificates
        </Link>
      }
    >
     <div className="max-w-4xl">
      {coming.length ? (
        <section>
          <h2 className="text-2xl tracking-tight">Coming up</h2>
          <Rows events={coming} />
        </section>
      ) : (
        <div className="rounded-3xl bg-surface px-6 py-12">
          <p className="text-lg">You have not joined a coming event.</p>
          <Link href="/events" className="mt-5 inline-flex min-h-14 items-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover">
            Find an event
          </Link>
        </div>
      )}
      {rest.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl tracking-tight">Past events, and events you left</h2>
          <Rows events={rest} />
        </section>
      )}
     </div>
    </PageHead>
  );
}
