import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { formatHours } from "@/lib/hours";
import { myMinutes } from "@/lib/hours-server";
import { myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { DeleteForm } from "./form";

export const metadata: Metadata = { title: "Delete your account" };

export default async function DeletePage() {
  const user = await requireUser();
  const [minutes, mine] = await Promise.all([myMinutes(user.id), myNgo(user.id)]);
  return (
    <FormPage title="Delete your account">
      <ul className="list-disc space-y-2 pl-5 text-lg">
        <li>Your name, email, contacts, feedback and list of events are deleted at once.</li>
        {minutes > 0 && (
          <li>
            You lose your {formatHours(minutes)}, and your certificates stop working. Anyone who checks their code sees that we do not know it.
          </li>
        )}
        <li>You give up your places at coming events.</li>
        {mine && <li>{mine.ngo.legal_name} leaves the site. The hours and certificates of its volunteers stay, and so do its name and the titles of its past events.</li>}
      </ul>
      <p>
        Do you want a copy first?{" "}
        <a href="/api/my-data" download className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Download your data
        </a>
        {minutes > 0 && (
          <>
            {" "}
            or{" "}
            <Link href="/my-hours" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              print your certificates
            </Link>
          </>
        )}
      </p>
      <DeleteForm />
    </FormPage>
  );
}
