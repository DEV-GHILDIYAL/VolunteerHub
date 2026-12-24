import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { asUser } from "@/lib/db";
import { isId, publicEvent, publicNgo } from "@/lib/event-server";
import { formatDate } from "@/lib/ngo";
import { openPhoto } from "@/lib/photos-server";
import { reportKinds, safeNext, withNext, type ReportKind } from "@/lib/report";
import { getSession } from "@/lib/session";
import { myPlace } from "@/lib/volunteer-server";
import { ReportForm } from "./form";

export const metadata: Metadata = { title: "Report a problem", robots: { index: false } };

type Mine = { id: string; reference: string; kind: ReportKind; about: string; created_at: Date; answer: string | null };

export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  const query = await searchParams;
  const one = (name: string) => (typeof query[name] === "string" && isId(query[name]) ? query[name] : undefined);
  const session = await getSession();
  const user = session?.user.id;
  const [event, ngo, volunteer] = [one("event"), one("ngo"), one("volunteer")];
  const wanted = one("photo");
  const photo = wanted && (await openPhoto(user ?? "", wanted, true)) ? wanted : undefined;
  const about =
    (event && ((await publicEvent(event))?.title ?? (user && (await myPlace(user, event))?.title))) ||
    (ngo && (await publicNgo(ngo))?.legal_name) ||
    (volunteer && user && "a volunteer at your event") ||
    (photo && "a photo") ||
    undefined;
  const target = event && about ? { event } : ngo && about ? { ngo } : volunteer && user ? { volunteer } : photo ? { photo } : {};
  const attendance = query.kind === "attendance" && Boolean(target.event);
  const asked = Object.entries(target).map(([what, id]) => `?${what}=${id}${attendance ? "&kind=attendance" : ""}`)[0] ?? "";
  // Each only where it can be true.
  const kinds = (Object.keys(reportKinds) as ReportKind[]).filter(
    (kind) => (kind !== "attendance" || (target.event && user)) && (kind !== "fake" || (!target.volunteer && !target.photo)) && (kind !== "photo" || target.photo),
  );
  const mine = user
    ? await asUser(
        user,
        async (client) =>
          (await client.query<Mine>("select id, reference, kind, about, created_at, answer from public.reports order by created_at desc limit 50")).rows,
      )
    : [];
  return (
    <FormPage title="Report a problem">
      <p className="rounded-3xl bg-error-tint px-5 py-4 text-lg font-medium text-error">
        Is someone in danger now? Call{" "}
        <a href="tel:112" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
          112
        </a>{" "}
        first. We are not an emergency service.
      </p>
      {about && !target.photo && (
        <p className="text-lg break-words">
          About: <strong>{about}</strong>
        </p>
      )}
      {!about && <p className="text-lg text-muted">To report an event or an NGO, you can also use the link on its own page. Then we know at once which one you mean.</p>}
      <p>Only our admins read this. We do not tell anyone that it came from you.</p>
      {wanted && !photo && <p className="font-medium">That photo is not on the site any more.</p>}
      {!user && (
        <p>
          You need no account for this. If you have one,{" "}
          <Link href={withNext("/login", safeNext(`/report${asked}`))} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            log in
          </Link>{" "}
          first, and you can read our answer here.
        </p>
      )}
      <ReportForm target={target} kinds={kinds} chosen={attendance ? "attendance" : target.photo ? "photo" : undefined} guest={!user} />
      {mine.length > 0 && (
        <section className="border-t border-line pt-8">
          <h2 className="text-2xl">Your reports</h2>
          <ul className="mt-4 space-y-3">
            {mine.map((report) => (
              <li key={report.id} className="rounded-3xl bg-page p-5">
                <p className="font-semibold break-words">
                  {reportKinds[report.kind]}: {report.about}
                </p>
                <p className="text-muted">
                  {report.reference}, {formatDate(report.created_at)}
                </p>
                <p className="mt-2 break-words whitespace-pre-line">{report.answer ? `Our answer: ${report.answer}` : "An admin has not answered yet."}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </FormPage>
  );
}
