import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { toIndia } from "@/lib/event";
import { myEvent } from "@/lib/event-server";
import { myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { EventForm } from "../forms";

export const metadata: Metadata = { title: "Create an event" };

export default async function NewEventPage({ searchParams }: PageProps<"/ngo/events/new">) {
  const user = await requireUser();
  if (!(await myNgo(user.id))?.ngo.can_publish) redirect("/ngo/events");
  const { copy } = await searchParams;
  // Someone else's event gives an empty form.
  const event = typeof copy === "string" ? await myEvent(user.id, copy) : undefined;
  return (
    <FormPage title="Create an event" intro={event ? "This is a copy. Choose the new times and look through the rest. Nobody sees it until you publish it." : "Nobody sees it until you publish it."}>
      <EventForm event={event} now={toIndia(new Date())} draft={`event:${user.id}`} />
    </FormPage>
  );
}
