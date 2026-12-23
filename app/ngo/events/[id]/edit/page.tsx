import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { toIndia } from "@/lib/event";
import { canEdit, myEvent } from "@/lib/event-server";
import { requireUser } from "@/lib/session";
import { EventForm } from "../../forms";

export const metadata: Metadata = { title: "Change an event" };

export default async function EditEventPage({ params }: PageProps<"/ngo/events/[id]/edit">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id, { proposed: true });
  if (!event) notFound();
  if (!canEdit(event)) redirect(`/ngo/events/${event.id}`);
  return (
    <FormPage
      title="Change the event"
      intro={
        event.status === "published"
          ? "If your NGO is new, we check changes to the texts, place, link and times first. Until then everyone sees the old version. Phone number and number of places change at once. Is it urgent? Call your volunteers: their numbers are on the Volunteers page."
          : undefined
      }
    >
      <EventForm event={event} opened={{ id: event.id, version: event.version }} now={toIndia(new Date())} />
    </FormPage>
  );
}
