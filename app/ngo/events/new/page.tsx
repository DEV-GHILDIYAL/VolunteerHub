import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { toIndia } from "@/lib/event";
import { myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { EventForm } from "../forms";

export const metadata: Metadata = { title: "Create an event" };

export default async function NewEventPage() {
  const user = await requireUser();
  if (!(await myNgo(user.id))?.ngo.can_publish) redirect("/ngo/events");
  return (
    <FormPage title="Create an event" intro="Nobody sees it until you publish it.">
      <EventForm now={toIndia(new Date())} />
    </FormPage>
  );
}
