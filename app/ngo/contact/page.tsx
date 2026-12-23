import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { isOpen, myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { ContactForm } from "../forms";

export const metadata: Metadata = { title: "People to contact" };

export default async function ContactPage() {
  const user = await requireUser();
  const mine = await myNgo(user.id);
  if (!mine || !isOpen(mine.ngo.status)) redirect("/ngo");
  return (
    <FormPage title="People to contact" intro="Part 2 of 3">
      <ContactForm ngo={mine.ngo} name={user.name} />
    </FormPage>
  );
}
