import type { Metadata } from "next";
import { FormPage } from "@/components/form-page";
import { requireUser } from "@/lib/session";
import { myContacts, myLikes } from "@/lib/volunteer-server";
import { LikesForm } from "./forms";

export const metadata: Metadata = { title: "What you like" };

export default async function VolunteerPage() {
  const user = await requireUser();
  const [likes, contacts] = await Promise.all([myLikes(user.id), myContacts(user.id)]);
  return (
    <FormPage title="What you like" intro="We use what you like only to pick events for you. Nobody else sees it.">
      <LikesForm likes={likes} contacts={contacts} />
    </FormPage>
  );
}
