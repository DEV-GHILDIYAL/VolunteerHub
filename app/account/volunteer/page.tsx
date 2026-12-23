import type { Metadata } from "next";
import { FormPage } from "@/components/form-page";
import { requireUser } from "@/lib/session";
import { myContacts, myLikes } from "@/lib/volunteer-server";
import { ContactsForm, LikesForm } from "./forms";

export const metadata: Metadata = { title: "What you like" };

export default async function VolunteerPage() {
  const user = await requireUser();
  const [likes, contacts] = await Promise.all([myLikes(user.id), myContacts(user.id)]);
  return (
    <FormPage title="What you like" intro="We use this only to pick events for you. Nobody else sees it.">
      <LikesForm likes={likes} />
      <section id="contacts" className="space-y-5 border-t border-line pt-8">
        <h2 className="text-2xl">Your contacts</h2>
        <p className="text-muted">Needed for events in person. An NGO sees them only when you have a confirmed place at its event, until 7 days after it.</p>
        <ContactsForm contacts={contacts} />
      </section>
    </FormPage>
  );
}
