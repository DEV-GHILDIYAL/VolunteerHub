import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetails } from "@/components/event-details";
import { EventStatus } from "@/components/event-status";
import { Facts } from "@/components/facts";
import { Feedback } from "@/components/feedback";
import type { EventStatus as Status } from "@/lib/event";
import { canEdit, myEvent } from "@/lib/event-server";
import { listOpens } from "@/lib/hours";
import { feedbackOf } from "@/lib/hours-server";
import { requireUser } from "@/lib/session";
import { CancelForm, DeleteDraft, PublishForm } from "../forms";

export const metadata: Metadata = { title: "Your event" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";
const next: Record<Status, string> = {
  draft: "Only you can see this. Read it once more, then publish it.",
  submitted: "An admin is reading it, because your NGO is new or the event was returned before. We will email you.",
  published: "Everyone can see it while your NGO is approved.",
  cancelled: "If visitors could see the event, its page now says that it is cancelled.",
  suspended: "Visitors cannot see this event. The reason is below.",
};

export default async function NgoEventPage({ params }: PageProps<"/ngo/events/[id]">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  if (!event) notFound();
  const over = event.ends_at <= new Date();
  const feedback = over ? await feedbackOf(user.id, event.id) : [];
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <Link href="/ngo/events" className={link}>
        Your events
      </Link>
      <h1 className="mt-2 max-w-4xl text-3xl break-words sm:text-4xl">{event.title}</h1>
      <p className="mt-3">
        <EventStatus event={event} />
      </p>
      <div className="mt-3 max-w-xl space-y-5">
        <p>{over && event.status === "published" ? "This event is over." : next[event.status]}</p>
        {event.status_reason && (
          <section className="rounded-lg border border-line bg-surface px-4 py-3">
            <h2 className="text-lg">{event.status === "cancelled" ? "The reason you gave" : "What the admin wrote"}</h2>
            <p className="mt-1 break-words whitespace-pre-line">{event.status_reason}</p>
          </section>
        )}
        <div className="flex flex-wrap gap-x-6">
          {canEdit(event) && (
            <Link href={`/ngo/events/${event.id}/edit`} className={link}>
              Change the event
            </Link>
          )}
          {event.status === "published" && (
            <Link href={`/events/${event.id}`} className={link}>
              Open the public page
            </Link>
          )}
          {event.status !== "draft" && (
            <Link href={`/ngo/events/${event.id}/volunteers`} className={link}>
              Volunteers: {event.confirmed_count} of {event.capacity} places taken
            </Link>
          )}
          {event.status === "published" && listOpens(event) <= new Date() && (
            <Link href={`/ngo/events/${event.id}/attendance`} className={link}>
              Attendance list
            </Link>
          )}
          {event.status === "draft" && <DeleteDraft id={event.id} />}
        </div>
        {event.status === "draft" && <PublishForm id={event.id} online={event.mode === "online"} />}
      </div>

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
        {(event.status === "published" || event.status === "submitted") && !over && (
          <section className="max-w-xl border-t border-line pt-8">
            <h2 className="mb-4 text-2xl">Cancel the event</h2>
            <CancelForm id={event.id} />
          </section>
        )}
      </EventDetails>
    </div>
  );
}
