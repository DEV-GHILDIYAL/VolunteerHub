import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { PictureRules, PictureUpload } from "@/components/picture-upload";
import { asUser } from "@/lib/db";
import { myNgo } from "@/lib/ngo-server";
import { picturesOf } from "@/lib/pictures-server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Logo and cover" };

export default async function PicturesPage() {
  const user = await requireUser();
  const mine = await myNgo(user.id);
  if (mine?.ngo.status !== "verified") redirect("/ngo");
  const pictures = await asUser(user.id, (client) => picturesOf(client, { ngo: mine.ngo.id }));
  return (
    <FormPage title="Logo and cover" intro="Your logo stands next to your name on every event. JPG, PNG or WebP.">
      <PictureRules />
      <p>Until three of your events have taken place, we look at each new picture before it goes online.</p>
      <PictureUpload kind="logo" pictures={pictures.filter(({ kind }) => kind === "logo")} />
      <PictureUpload kind="cover" pictures={pictures.filter(({ kind }) => kind === "cover")} />
      <Link href={`/ngos/${mine.ngo.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
        Open your public page
      </Link>
    </FormPage>
  );
}
