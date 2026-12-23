import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetails } from "@/components/event-details";
import { EventStatus } from "@/components/event-status";
import { Facts } from "@/components/facts";
import { Feedback } from "@/components/feedback";
import { Notice } from "@/components/form";
import { PictureRules, PictureUpload } from "@/components/picture-upload";
import { WorkToDo } from "@/components/work-to-do";
import type { EventStatus as Status } from "@/lib/event";
import { canEdit, myEvent, myWork } from "@/lib/event-server";
import { listOpens } from "@/lib/hours";
import { feedbackOf } from "@/lib/hours-server";
import { asUser } from "@/lib/db";
import { picturesOf } from "@/lib/pictures-server";
import { requireUser } from "@/lib/session";
import { CancelForm, DeleteDraft, EndForm, PublishForm } from "../forms";

export const metadata: Metadata = { title: "Your event" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";
const next: Record<Status, string> = {
  draft: "Only you can see this. Read it once more, then publish it.",
  submitted: "An admin is reading it, because your NGO is new or the event was returned before. We will email you.",
  published: "Everyone can see it while your NGO is approved.",
  cancelled: "If visitors could see the event, its page now says that it is cancelled.",
  suspended: "Visitors cannot see this event. The reason is below.",
};

export default async function NgoEventPage({ params, searchParams }: PageProps<"/ngo/events/[id]">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  if (!event) notFound();
  const now = new Date();
  const { saved } = await searchParams;
  const over = event.ends_at <= now;
  const running = event.status === "published" && event.starts_at <= now && !over;
  const work = (await myWork(user.id)).get(event.id);
  const pictures = await asUser(user.id, (client) => picturesOf(client, { event: event.id }));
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
        {saved && (
          <Notice kind="success">
            Saved.
            {event.status === "published" && !event.proposed_at && event.confirmed_count > 0 && event.ends_at > now &&
              " If you changed the time, the place or the contact, we email everyone with a place within ten minutes. Is it urgent? Call them too."}
          </Notice>
        )}
        <p>{over && event.status === "published" ? "This event is over." : next[event.status]}</p>
        {event.status === "published" && <WorkToDo event={event} work={work} />}
        {event.proposed_at && (
          <p className="rounded-lg bg-warning-tint px-4 py-3 font-medium text-warning">
            We are checking your change. Until then, everyone sees the version below. People with a place can still come, and your attendance list works.
          </p>
        )}
        {event.change_answer && (
          <section className="rounded-lg border border-line bg-surface px-4 py-3">
            <h2 className="text-lg">We did not accept your change</h2>
            <p className="mt-1 break-words whitespace-pre-line">{event.change_answer}</p>
            {canEdit(event) && (
              <Link href={`/ngo/events/${event.id}/edit`} className={link}>
                Change it again
              </Link>
            )}
          </section>
        )}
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
          {event.status === "published" && !over && (
            <Link href={`/events/${event.id}#share`} className={link}>
              Share this event
            </Link>
          )}
          {event.status !== "draft" && (
            <Link href={`/ngo/events/${event.id}/volunteers`} className={link}>
              Volunteers: {event.confirmed_count} of {event.capacity} places taken
            </Link>
          )}
          {event.status === "published" && listOpens(event) <= now && (
            <Link href={`/ngo/events/${event.id}/attendance`} className={link}>
              Attendance list
            </Link>
          )}
          <Link href={`/ngo/events/new?copy=${event.id}`} className={link}>
            Copy this event
          </Link>
          {event.status === "draft" && <DeleteDraft id={event.id} />}
        </div>
        {!over && (event.status === "draft" || event.status === "submitted" || event.status === "published") && (
          <section className="space-y-4 border-t border-line pt-6">
            <PictureUpload kind="event" event={event.id} pictures={pictures} withEvent={event.status !== "published"} />
            <PictureRules />
          </section>
        )}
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
        {over && event.status === "published" && !feedback.length && <p className="text-muted">What volunteers said: you see it here once five people have answered.</p>}
        {running && (
          <section className="max-w-xl border-t border-line pt-8">
            <h2 className="text-2xl">End the event early</h2>
            <p className="mt-2 mb-4">
              Use this if you stop before the planned end, for example because of rain. Hours count until now. The attendance list stays open for 72 hours.
            </p>
            <EndForm id={event.id} />
          </section>
        )}
        {(event.status === "published" || event.status === "submitted") && !over && !running && (
          <section className="max-w-xl border-t border-line pt-8">
            <h2 className="mb-4 text-2xl">Cancel the event</h2>
            <CancelForm id={event.id} />
          </section>
        )}
      </EventDetails>
    </div>
  );
}
