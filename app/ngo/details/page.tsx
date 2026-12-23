import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { todayInIndia } from "@/lib/ngo";
import { isOpen, myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { DetailsForm } from "../forms";

export const metadata: Metadata = { title: "NGO details" };

export default async function DetailsPage() {
  const mine = await myNgo((await requireUser()).id);
  if (mine && !isOpen(mine.ngo.status)) redirect("/ngo");
  return (
    <FormPage title="NGO details" intro="Part 1 of 3">
      <DetailsForm ngo={mine?.ngo} today={todayInIndia()} />
    </FormPage>
  );
}
