import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { myEvent } from "@/lib/event-server";
import { listCloses, listOpens } from "@/lib/hours";
import { requireUser } from "@/lib/session";
import { volunteersOf, type Volunteer } from "@/lib/volunteer-server";
import { Decide } from "./decide";

export const metadata: Metadata = { title: "Volunteers" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";
const call = (number: string) => (
  <a href={`tel:${number}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
    {number}
  </a>
);

function People({ title, people, open }: { title: string; people: Volunteer[]; open: boolean }) {
  if (!people.length) return null;
  return (
    <section className="mt-10">
      <h2 className="text-2xl tracking-tight">
        {title}: {people.length}
      </h2>
      <ul className="mt-4 space-y-3">
        {people.map((person) => (
          <li key={person.id} className="rounded-3xl bg-surface p-5 sm:p-6">
            <h3 className="text-xl tracking-tight break-words">{person.name}</h3>
            {person.phone && <p>Phone: {call(person.phone)}</p>}
            {person.emergency_phone && (
              <p className="break-words">
                In an emergency, call {person.emergency_name}: {call(person.emergency_phone)}
              </p>
            )}
            {person.needs && <p className="mt-2 break-words whitespace-pre-line">Support needed: {person.needs}</p>}
            {open && (person.status === "pending" || person.status === "waitlisted") && <Decide id={person.id} name={person.name} waiting={person.status === "waitlisted"} />}
            <Link href={`/report?volunteer=${person.id}`} aria-label={`Report ${person.name}`} className="mt-2 inline-flex min-h-11 items-center text-muted underline underline-offset-4">
              Report
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function VolunteersPage({ params }: PageProps<"/ngo/events/[id]/volunteers">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  if (!event || event.status === "draft") notFound();
  const people = await volunteersOf(user.id, event.id);
  const open = event.status === "published" && event.starts_at > new Date();
  const group = (status: Volunteer["status"]) => people.filter((person) => person.status === status);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link href={`/ngo/events/${event.id}`} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
        <span className="min-w-0 break-words">{event.title}</span>
      </Link>
      <h1 className="mt-2 text-4xl tracking-tighter sm:text-5xl">Volunteers</h1>
      <p className="mt-3 text-lg">
        {event.confirmed_count} of {event.capacity} places are taken.
      </p>
      <p className="mt-1 max-w-prose text-muted">
        Use phone numbers only for this event. They disappear from this page 7 days after it.
      </p>
      <p className="mt-3 flex flex-wrap gap-x-6">
        {event.status === "published" && listOpens(event) <= new Date() && (
          <Link href={`/ngo/events/${event.id}/attendance`} className={link}>
            Attendance list
          </Link>
        )}
        {event.status === "published" && event.confirmed_count > 0 && listCloses(event) > new Date() && (
          <Link href={`/ngo/events/${event.id}/print`} className={link}>
            Print a list of names
          </Link>
        )}
      </p>
      {!people.length && <p className="mt-10 rounded-3xl bg-surface px-6 py-12 text-lg">Nobody has joined yet.</p>}
      <People title="Waiting for your answer" people={group("pending")} open={open} />
      <People title="Confirmed" people={[...group("confirmed"), ...group("attended"), ...group("no_show")]} open={open} />
      <People title="Waiting list" people={group("waitlisted")} open={open} />
    </div>
  );
}
