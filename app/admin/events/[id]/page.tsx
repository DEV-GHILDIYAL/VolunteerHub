import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetails } from "@/components/event-details";
import { EventStatus } from "@/components/event-status";
import { Facts } from "@/components/facts";
import { Feedback } from "@/components/feedback";
import { asUser } from "@/lib/db";
import { formatMoment, modes } from "@/lib/event";
import { isId, privateEvent, type PrivateEvent } from "@/lib/event-server";
import { feedbackOf, hoursOf } from "@/lib/hours-server";
import { picturesOf } from "@/lib/pictures-server";
import { requireAdmin } from "@/lib/session";
import { PictureCheck, PictureQuestions } from "../../picture-check";
import { HoursCheck } from "./hours-check";
import { EventReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Check an event" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

const changeable = {
  title: "Title", description: "About the event", work: "What volunteers will do", starts_at: "Start", ends_at: "End", closes_at: "Last time to join",
  mode: "In person or online", venue: "Place", city: "City or town", state: "State", pin: "PIN code", map_url: "Map link", meeting_url: "Meeting link",
  risks: "Risks", first_aid: "First aid", women_facilities: "Facilities for women", bring: "What to bring", provided: "What the NGO provides",
  accessibility: "Access for disabled people",
} as const;

/** What the change replaces, with the old words. */
function before(live: PrivateEvent, event: PrivateEvent) {
  const words = (one: PrivateEvent, field: keyof typeof changeable) => {
    const value = one[field];
    return value instanceof Date ? formatMoment(value) : field === "mode" ? modes[one.mode] : value;
  };
  return (Object.keys(changeable) as (keyof typeof changeable)[])
    .filter((field) => words(live, field) !== words(event, field))
    .map((field) => [changeable[field], words(live, field)] as [string, string | null]);
}

export default async function EventReviewPage({ params }: PageProps<"/admin/events/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  const live = isId(id) ? await asUser(admin.id, (client) => privateEvent(client, id)) : undefined;
  if (!live) notFound();
  const changing = live.status === "published" && !!live.proposed_at;
  const event = (changing && (await asUser(admin.id, (client) => privateEvent(client, id, { proposed: true })))) || live;
  const [hours, feedback, pictures] = await Promise.all([
    hoursOf(admin.id, event.id),
    feedbackOf(admin.id, event.id),
    asUser(admin.id, (client) => picturesOf(client, { event: id })),
  ]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <Link href="/admin" className={link}>
        Admin
      </Link>
      <h1 className="mt-2 max-w-4xl text-3xl break-words sm:text-4xl">{event.title}</h1>
      <p className="mt-2">
        <Link href={`/admin/ngos/${event.ngo_id}`} className={`${link} max-w-full`}>
          <span className="min-w-0 break-words">{event.ngo_name}</span>
        </Link>
      </p>
      <p className="mt-1">
        <EventStatus event={{ ...event, changing }} />
      </p>
      {changing && (
        <section className="mt-5 max-w-3xl rounded-lg bg-warning-tint px-4 py-3">
          <p className="font-medium text-warning">This event is online. The NGO wants to change it. You see the new version.</p>
          <h2 className="mt-3 text-lg">Before</h2>
          <Facts rows={before(live, event)} />
        </section>
      )}
      {event.status_reason && <p className="mt-4 max-w-prose break-words whitespace-pre-line">Reason: {event.status_reason}</p>}
      {pictures.some(({ state }) => state !== "refused") && (
        <section className="mt-8 max-w-2xl">
          <h2 className="text-2xl">Picture</h2>
          {event.status === "submitted" && <p className="mt-1">It goes online when you approve the event. If something is wrong with it, refuse it here.</p>}
          <PictureQuestions />
          <div className="mt-4 space-y-8">
            {pictures.map((picture) => (
              <PictureCheck key={picture.id} picture={picture} back={`/admin/events/${event.id}`} canApprove={event.status === "published"} />
            ))}
          </div>
        </section>
      )}
      <EventDetails event={event}>
        <section>
          <h2 className="text-2xl">Not shown to visitors</h2>
          <Facts
            rows={[
              ["Coordinator", event.coordinator_name],
              ["Phone", event.coordinator_phone],
              ...(event.mode === "online" ? [["Meeting link", event.meeting_url] as [string, string | null]] : []),
            ]}
          />
        </section>
        <Feedback given={feedback} />
        <HoursCheck id={event.id} people={hours} own={event.owner_id === admin.id} />
        {event.owner_id === admin.id ? (
          <p className="font-medium">This is an event of your own NGO, so another admin has to decide.</p>
        ) : (
          <EventReviewForm id={event.id} status={event.status} sentAt={changing ? event.proposed_at : event.sent_at} changing={changing} />
        )}
      </EventDetails>
    </div>
  );
}
