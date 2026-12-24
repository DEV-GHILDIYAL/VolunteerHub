import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetails } from "@/components/event-details";
import { EventStatus } from "@/components/event-status";
import { Facts } from "@/components/facts";
import { Feedback } from "@/components/feedback";
import { PageHead } from "@/components/page-head";
import { asUser } from "@/lib/db";
import { differences } from "@/lib/event-change";
import { isId, privateEvent } from "@/lib/event-server";
import { feedbackOf, hoursOf } from "@/lib/hours-server";
import { picturesOf } from "@/lib/pictures-server";
import { photosOf } from "@/lib/photos-server";
import { requireAdmin } from "@/lib/session";
import { PictureCheck, PictureQuestions } from "../../picture-check";
import { PhotoCheck, PhotoQuestions } from "../../photo-check";
import { HoursCheck } from "./hours-check";
import { EventReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Check an event" };

export default async function EventReviewPage({ params }: PageProps<"/admin/events/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  const live = isId(id) ? await asUser(admin.id, (client) => privateEvent(client, id)) : undefined;
  if (!live) notFound();
  const changing = live.status === "published" && !!live.proposed_at;
  const event = (changing && (await asUser(admin.id, (client) => privateEvent(client, id, { proposed: true })))) || live;
  const [hours, feedback, pictures, photos] = await Promise.all([
    hoursOf(admin.id, event.id),
    feedbackOf(admin.id, event.id),
    asUser(admin.id, (client) => picturesOf(client, { event: id })),
    photosOf(admin.id, id),
  ]);
  return (
    <PageHead
      back={["/admin", "Admin"]}
      title={event.title}
      intro={
        <Link href={`/admin/ngos/${event.ngo_id}`} className="inline-flex min-h-11 max-w-full items-center font-medium underline underline-offset-4">
          <span className="min-w-0 break-words">{event.ngo_name}</span>
        </Link>
      }
      aside={<EventStatus event={{ ...event, changing }} />}
    >
      {changing && (
        <section className="mt-5 max-w-3xl rounded-2xl bg-warning-tint px-5 py-4">
          <p className="font-medium text-warning">This event is online. The NGO wants to change it. You see the new version.</p>
          <h2 className="mt-3 text-lg">Before</h2>
          <Facts rows={differences(live, event)} />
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
      {photos.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl">Photos of the event: {photos.length}</h2>
          <PhotoQuestions />
          <div className="mt-4 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo) => (
              <PhotoCheck key={photo.id} photo={photo} back={`/admin/events/${event.id}`} />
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
    </PageHead>
  );
}
