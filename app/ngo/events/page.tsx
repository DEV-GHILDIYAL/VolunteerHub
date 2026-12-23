import type { Metadata } from "next";
import Link from "next/link";
import { EventRows } from "@/components/event-rows";
import { asUser } from "@/lib/db";
import { eventsOf, myWork } from "@/lib/event-server";
import { myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your events" };

export default async function NgoEventsPage() {
  const user = await requireUser();
  const mine = await myNgo(user.id);
  const events = mine ? await asUser(user.id, (client) => eventsOf(client, "n.owner_id = $1", user.id)) : [];
  const work = await myWork(user.id);
  const can = mine?.ngo.can_publish;
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <Link href="/ngo" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
        Your NGO
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl">Your events</h1>
        {can && (
          <Link
            href="/ngo/events/new"
            className="flex min-h-12 items-center justify-center rounded-lg bg-primary px-6 text-lg font-medium text-on-primary hover:bg-primary-hover active:bg-primary-active"
          >
            Create an event
          </Link>
        )}
      </div>
      {!can && (
        <p className="mt-6 rounded-lg bg-warning-tint px-4 py-3 font-medium text-warning">
          {mine?.ngo.status === "verified"
            ? "The approval of your NGO has run out. Renew it to post new events."
            : "Your NGO is not approved right now, so visitors cannot see its events and you cannot add any."}
        </p>
      )}
      {can && (
        <Link href="/ngo/pictures" className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Logo and cover picture
        </Link>
      )}
      <div className="mt-8">
        {events.length ? (
          <EventRows events={events} base="/ngo/events" work={work} />
        ) : (
          <p className="text-lg text-muted">There are none yet. Until three of your events have taken place, we read each new one before it is public.</p>
        )}
      </div>
    </div>
  );
}
