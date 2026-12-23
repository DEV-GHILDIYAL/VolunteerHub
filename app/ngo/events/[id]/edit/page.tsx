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
  const event = await myEvent(user.id, (await params).id);
  if (!event) notFound();
  if (!canEdit(event)) redirect(`/ngo/events/${event.id}`);
  return (
    <FormPage
      title="Change the event"
      intro={event.status === "published" ? "If your NGO is new, we check the event again, and visitors cannot see it until then." : undefined}
    >
      <EventForm event={event} now={toIndia(new Date())} />
    </FormPage>
  );
}
