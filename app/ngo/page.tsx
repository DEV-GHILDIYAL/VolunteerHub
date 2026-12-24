import { CalendarDays, Circle, CircleCheck, Globe, Image as ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { NgoStatus } from "@/components/ngo-status";
import { PageHead, Tile, Tiles } from "@/components/page-head";
import { asUser } from "@/lib/db";
import { workLeft } from "@/lib/event";
import { myWork } from "@/lib/event-server";
import { formatDate } from "@/lib/ngo";
import { isOpen, myNgo, type Ngo } from "@/lib/ngo-server";
import { picturesOf } from "@/lib/pictures-server";
import { getSession } from "@/lib/session";
import { Reopen, SendApplication } from "./forms";

export const metadata: Metadata = { title: "Your NGO" };

const needs = [
  "The registration certificate, trust deed or certificate of incorporation",
  "The registration number, date and state, as on the certificate",
  "A letter on the NGO’s letterhead that lets you represent it, signed by a different office bearer",
  "The name and email of someone who will answer complaints",
  "Files as PDF, JPG or PNG, up to 5 MB each",
];

const next: Record<Ngo["status"], string> = {
  draft: "Finish the three parts below, then send it. What you save stays here, so you can come back later.",
  submitted: "An admin is checking your application. We will email you when there is an answer. You cannot change it until then.",
  changes_requested: "Fix what is written below, then send it again.",
  verified: "We checked your registration and that you speak for this NGO.",
  rejected: "We could not approve this NGO.",
  suspended: "This NGO cannot post events for now. The reason is below.",
};

export default async function NgoPage() {
  // Anyone can read what is needed before they make an account.
  const session = await getSession();
  const mine = session ? await myNgo(session.user.id) : undefined;

  if (!mine) {
    return (
      <FormPage title="Register your NGO" intro="It is free. We check every NGO before it can post events.">
        <h2 className="text-2xl">What you will need</h2>
        <ul className="list-disc space-y-2 pl-5">
          {needs.map((need) => (
            <li key={need}>{need}</li>
          ))}
        </ul>
        <p className="font-medium">Never upload an Aadhaar card. We do not need it.</p>
        <Link
          href={session ? "/ngo/details" : "/sign-up?next=/ngo"}
          className="flex min-h-14 items-center justify-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active"
        >
          {session ? "Start the application" : "Create an account and start"}
        </Link>
        {!session && (
          <p>
            Already have an account?{" "}
            <Link href="/login?next=/ngo" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
              Log in
            </Link>
          </p>
        )}
      </FormPage>
    );
  }

  const { ngo, files } = mine;
  const work = [...(await myWork(ngo.owner_id)).values()];
  const todo = workLeft(work);
  const pictures = await asUser(ngo.owner_id, (client) => picturesOf(client, { ngo: ngo.id }));
  const has = (kind: string) => files.some((file) => file.kind === kind);
  const parts = [
    { href: "/ngo/details", label: "NGO details", done: true },
    { href: "/ngo/contact", label: "People to contact", done: Boolean(ngo.contact_name) },
    { href: "/ngo/documents", label: "Documents", done: has("registration") && has("authorisation") },
  ];
  const expired = ngo.status === "verified" && !ngo.can_publish;

  return (
    <PageHead title={ngo.legal_name} aside={<NgoStatus status={ngo.status} canPublish={ngo.can_publish} />} intro={expired ? "The approval has run out, so this NGO cannot post events until we check it again." : next[ngo.status]}>
      {ngo.status === "verified" && (
        <Tiles>
          <Tile href="/ngo/events" Icon={CalendarDays} title="Your events" busy={Boolean(todo)}>
            {todo || "Create, change and look back"}
          </Tile>
          <Tile href="/ngo/pictures" Icon={ImageIcon} title="Logo and cover picture">
            {pictures.some(({ kind, state }) => kind === "logo" && state !== "refused") ? "Change what visitors see" : "You have no logo yet"}
          </Tile>
          <Tile href={`/ngos/${ngo.id}`} Icon={Globe} title="Your public page">
            What visitors read about you
          </Tile>
        </Tiles>
      )}
     <div className="mt-8 max-w-2xl space-y-5">
        {ngo.status === "verified" && ngo.verified_until && (
          <p className="text-lg font-medium">
            {expired ? "Approved until" : "Approval lasts until"} {formatDate(ngo.verified_until)}
          </p>
        )}
      {ngo.status_reason && (
        <section className="rounded-3xl border border-line bg-surface px-6 py-5">
          <h2 className="text-lg">What the admin wrote</h2>
          <p className="mt-1 break-words whitespace-pre-line">{ngo.status_reason}</p>
        </section>
      )}

      {isOpen(ngo.status) && (
        <>
          <ol className="divide-y divide-line rounded-3xl bg-surface px-6 py-2">
            {parts.map((part) => (
              <li key={part.href} className="flex items-center justify-between gap-4 py-2">
                <Link href={part.href} className="inline-flex min-h-11 items-center text-lg font-medium text-primary underline underline-offset-4">
                  {part.label}
                </Link>
                <span className={`inline-flex items-center gap-1.5 font-medium ${part.done ? "text-success" : "text-muted"}`}>
                  {part.done ? <CircleCheck className="size-4" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
                  {part.done ? "Done" : "To do"}
                </span>
              </li>
            ))}
          </ol>
          {parts.every((part) => part.done) && <SendApplication />}
        </>
      )}

      {ngo.status === "rejected" && !ngo.appealed && (
        <Reopen label="Change it and appeal">You can change the application and send it once more. A second refusal is final.</Reopen>
      )}
      {ngo.status === "verified" && (
        <Reopen label={expired ? "Renew the approval" : "Change the details"}>
          {expired
            ? "Check that everything is still right, then send it again."
            : "We check an NGO again after a change. Until that is done, visitors cannot see its events, volunteers are told not to go, and attendance lists are closed. Do this only when you have no event in the next days."}
        </Reopen>
      )}
     </div>
    </PageHead>
  );
}
