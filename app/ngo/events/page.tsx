import type { Metadata } from "next";
import Link from "next/link";
import { EventRows } from "@/components/event-rows";
import { mainButton, PageHead, pill } from "@/components/page-head";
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
    <PageHead
      back={["/ngo", "Your NGO"]}
      title="Your events"
      aside={
        can && (
          <Link href="/ngo/events/new" className={mainButton}>
            Create an event
          </Link>
        )
      }
    >
      {!can && (
        <p className="mb-6 rounded-2xl bg-warning-tint px-5 py-4 font-medium text-warning">
          {mine?.ngo.status === "verified"
            ? "The approval of your NGO has run out. Renew it to post new events."
            : "Your NGO is not approved right now, so visitors cannot see its events and you cannot add any."}
        </p>
      )}
      {can && (
        <Link href="/ngo/pictures" className={`${pill} mb-6`}>
          Logo and cover picture
        </Link>
      )}
      <div>
        {events.length ? (
          <EventRows events={events} base="/ngo/events" work={work} />
        ) : (
          <p className="text-lg text-muted">There are none yet. Until three of your events have taken place, we read each new one before it is public.</p>
        )}
      </div>
    </PageHead>
  );
}
