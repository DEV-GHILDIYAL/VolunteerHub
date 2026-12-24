import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, pill } from "@/components/page-head";
import { notFound } from "next/navigation";
import { Notice } from "@/components/form";
import { formatMoment, formatRecent, formatWhen } from "@/lib/event";
import { myEvent } from "@/lib/event-server";
import { clockOf, formatHours, listCloses, listOpens, listResult } from "@/lib/hours";
import { requireUser } from "@/lib/session";
import { volunteersOf } from "@/lib/volunteer-server";
import { AttendanceList } from "./list";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage({ params, searchParams }: PageProps<"/ngo/events/[id]/attendance">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  if (!event || event.status !== "published") notFound();
  const { submitted, ended } = await searchParams;
  const now = new Date();
  const open = listOpens(event) <= now && listCloses(event) >= now;
  const people = (await volunteersOf(user.id, event.id))
    .filter(({ status }) => status === "confirmed" || status === "attended" || status === "no_show")
    .sort((a, b) => a.name.localeCompare(b.name));
  const result = (person: (typeof people)[number]) =>
    person.status === "attended" ? `${formatHours(person.minutes)} given` : person.status === "no_show" ? "Marked as absent" : "";
  return (
    <PageHead narrow back={[`/ngo/events/${event.id}`, event.title]} title="Attendance" intro={formatWhen(event.starts_at, event.ends_at)}>
      <p className="max-w-prose text-muted">
        {open
          ? `Look at each person and match the name to the face. Times save by themselves. Hours count only inside the time of the event, in full quarter hours, from 30 minutes on, and 6 hours a day at most. The list closes on ${formatMoment(listCloses(event))}.`
          : listOpens(event) > now
            ? `The list opens on ${formatMoment(listOpens(event))}, an hour before the event.`
            : "The list is closed, because more than 72 hours have passed since the event."}
      </p>
      {people.length > 0 && listCloses(event) >= now && (
        <Link href={`/ngo/events/${event.id}/print`} className={`${pill} mt-4`}>
          Print a list of names
        </Link>
      )}
      {ended && event.ends_at <= now && !submitted && (
        <div className="mt-5">
          <Notice kind="success">{`The event ended on ${formatRecent(event.ends_at)}. We are emailing everyone who had a place. Now write down who came.`}</Notice>
        </div>
      )}
      {submitted && (
        <div className="mt-5">
          <Notice kind="success">{listResult(event, people)}</Notice>
          <Link href={`/ngo/events/${event.id}/photos`} className={`${pill} mt-3`}>
            Now add photos
          </Link>
        </div>
      )}
      {!people.length ? (
        <p className="mt-8 rounded-3xl bg-surface px-6 py-12 text-lg">Nobody has a confirmed place.</p>
      ) : open ? (
        <AttendanceList
          eventId={event.id}
          canSubmit={event.starts_at <= now}
          whole={event.ends_at <= now ? { arrived: clockOf(event.starts_at), left: clockOf(event.ends_at) } : undefined}
          people={people.map((person) => ({
            id: person.id,
            name: person.name,
            arrived: person.arrived_at ? clockOf(person.arrived_at) : "",
            left: person.left_at ? clockOf(person.left_at) : "",
            absent: person.absent,
            version: person.version,
            done: result(person),
            locked: person.revoked,
          }))}
        />
      ) : (
        <ul className="mt-8 space-y-3">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap justify-between gap-x-4 rounded-3xl bg-surface p-5">
              <span className="min-w-0 font-semibold break-words">{person.name}</span>
              <span className="text-muted">{person.revoked ? "Taken back by an admin" : result(person) || "Nothing recorded"}</span>
            </li>
          ))}
        </ul>
      )}
    </PageHead>
  );
}
