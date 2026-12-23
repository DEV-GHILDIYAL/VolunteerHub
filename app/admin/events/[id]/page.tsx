import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetails } from "@/components/event-details";
import { EventStatus } from "@/components/event-status";
import { Facts } from "@/components/facts";
import { Feedback } from "@/components/feedback";
import { asUser } from "@/lib/db";
import { isId, privateEvent } from "@/lib/event-server";
import { feedbackOf, hoursOf } from "@/lib/hours-server";
import { requireAdmin } from "@/lib/session";
import { HoursCheck } from "./hours-check";
import { EventReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Check an event" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

export default async function EventReviewPage({ params }: PageProps<"/admin/events/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  const event = isId(id) ? await asUser(admin.id, (client) => privateEvent(client, id)) : undefined;
  if (!event) notFound();
  const [hours, feedback] = await Promise.all([hoursOf(admin.id, event.id), feedbackOf(admin.id, event.id)]);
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
        <EventStatus event={event} />
      </p>
      {event.status_reason && <p className="mt-4 max-w-prose break-words whitespace-pre-line">Reason: {event.status_reason}</p>}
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
          <EventReviewForm id={event.id} status={event.status} sentAt={event.sent_at} />
        )}
      </EventDetails>
    </div>
  );
}
