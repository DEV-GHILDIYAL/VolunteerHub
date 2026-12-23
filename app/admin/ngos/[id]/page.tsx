import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventRows } from "@/components/event-rows";
import { Facts } from "@/components/facts";
import { NgoStatus } from "@/components/ngo-status";
import { emailsOf } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { eventsOf, isId } from "@/lib/event-server";
import { decisions, documents, formatDate, kinds, type Decision, type DocumentKind } from "@/lib/ngo";
import { ngoById } from "@/lib/ngo-server";
import { picturesOf } from "@/lib/pictures-server";
import { requireAdmin } from "@/lib/session";
import { PictureCheck } from "../../picture-check";
import { RemoveFile, ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Check an NGO" };

type Review = { id: string; admin_id: string | null; decision: Decision; reason: string | null; notes: string | null; created_at: Date };
const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

export default async function ReviewPage({ params }: PageProps<"/admin/ngos/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isId(id)) notFound();
  const found = await asUser(admin.id, async (client) => {
    const application = await ngoById(client, id);
    if (!application) return undefined;
    const same = await client.query<{ id: string; legal_name: string; state: string }>(
      `select o.id, o.legal_name, o.state from public.ngos o join public.ngos n on n.id = $1
       where o.id <> n.id and o.submitted_at is not null and (o.registration_key = n.registration_key or o.darpan_key = n.darpan_key)
       limit 20`,
      [id],
    );
    const reviews = await client.query<Review>(
      "select id, admin_id, decision, reason, notes, created_at from public.ngo_reviews where ngo_id = $1 order by id desc",
      [id],
    );
    return { ...application, same: same.rows, reviews: reviews.rows, events: await eventsOf(client, "e.ngo_id = $1", id), pictures: await picturesOf(client, { ngo: id }) };
  });
  if (!found) notFound();
  const { ngo, files, same, reviews, events, pictures } = found;
  const emails = await emailsOf([ngo.owner_id, ...reviews.flatMap((review) => review.admin_id ?? [])]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <Link href="/admin" className={link}>
        Admin
      </Link>
      <h1 className="mt-2 text-3xl break-words sm:text-4xl">{ngo.legal_name}</h1>
      <p className="mt-3">
        <NgoStatus status={ngo.status} canPublish={ngo.can_publish} />
      </p>

      {same.length > 0 && (
        <section className="mt-6 rounded-lg bg-warning-tint px-4 py-3">
          <h2 className="text-lg text-warning">Another application has the same registration number or Darpan ID</h2>
          <ul>
            {same.map((other) => (
              <li key={other.id}>
                <Link href={`/admin/ngos/${other.id}`} className={link}>
                  {other.legal_name}, {other.state}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="mt-10 text-2xl">NGO details</h2>
      <Facts
        rows={[
          ["Type", kinds[ngo.kind]],
          ["Registration number", ngo.registration_number],
          ["State", ngo.state],
          ["Registered on", formatDate(ngo.registered_on)],
          ["Expires on", ngo.expires_on && formatDate(ngo.expires_on)],
          ["Darpan ID", ngo.darpan_id],
          ["Address", ngo.address],
          [
            "Website",
            ngo.website && (
              <a key="website" href={ngo.website} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4">
                {ngo.website}
              </a>
            ),
          ],
          ["Causes", ngo.causes.join(", ")],
          ["What it does", ngo.description],
          ["Approved until", ngo.verified_until && formatDate(ngo.verified_until)],
        ]}
      />

      <h2 className="mt-10 text-2xl">People</h2>
      <Facts
        rows={[
          ["Applicant", ngo.contact_name],
          ["Role", ngo.contact_role],
          ["Phone", ngo.contact_phone],
          ["Login email", emails.get(ngo.owner_id)],
          ["Complaints go to", ngo.complaints_name],
          ["Complaints email", ngo.complaints_email],
        ]}
      />

      <h2 className="mt-10 text-2xl">Documents</h2>
      <p className="mt-2 text-muted">Each download is recorded. Open files only on a computer that is up to date.</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {(Object.keys(documents) as DocumentKind[]).map((kind) => {
          const file = files.find((f) => f.kind === kind);
          return (
            <li key={kind} className="py-2.5">
              <p className="font-medium">{documents[kind].label}</p>
              {file ? (
                <div className="flex flex-wrap items-center gap-x-6">
                  <a href={`/api/documents/${file.id}`} download className={link} aria-label={`Download: ${documents[kind].label}`}>
                    Download
                  </a>
                  <RemoveFile id={file.id} label={documents[kind].label} />
                </div>
              ) : (
                <p className="text-muted">Not given</p>
              )}
            </li>
          );
        })}
      </ul>

      {ngo.owner_id === admin.id ? (
        <p className="mt-10 font-medium">This is your own NGO, so another admin has to decide.</p>
      ) : (
        <ReviewForm id={ngo.id} status={ngo.status} submittedAt={ngo.submitted_at!} />
      )}

      {pictures.some(({ state }) => state !== "refused") && (
        <>
          <h2 className="mt-10 mb-3 text-2xl">Logo and cover</h2>
          <div className="grid gap-8 sm:grid-cols-2">
            {pictures.map((picture) => (
              <PictureCheck key={picture.id} picture={picture} back={`/admin/ngos/${ngo.id}`} canApprove />
            ))}
          </div>
        </>
      )}

      {events.length > 0 && (
        <>
          <h2 className="mt-10 mb-3 text-2xl">Events</h2>
          <EventRows events={events} base="/admin/events" />
        </>
      )}

      <h2 className="mt-10 text-2xl">Earlier decisions</h2>
      {reviews.length === 0 && <p className="mt-2 text-muted">None yet.</p>}
      <ul className="mt-3 space-y-5">
        {reviews.map((review) => (
          <li key={review.id} className="border-t border-line pt-3">
            <p className="font-bold">{decisions[review.decision]}</p>
            <p className="break-words text-muted">
              {formatDate(review.created_at)}, {(review.admin_id && emails.get(review.admin_id)) ?? "an admin whose account is gone"}
            </p>
            {review.reason && <p className="mt-1 break-words whitespace-pre-line">Reason: {review.reason}</p>}
            {review.notes && <p className="mt-1 break-words whitespace-pre-line">Private notes: {review.notes}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
