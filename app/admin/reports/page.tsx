import type { Metadata } from "next";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { formatMoment } from "@/lib/event";
import { reportKinds, type ReportKind } from "@/lib/report";
import { requireAdmin } from "@/lib/session";
import { ReportTools } from "./forms";

export const metadata: Metadata = { title: "Reports" };

type Report = {
  id: string;
  reference: string;
  kind: ReportKind;
  urgent: boolean;
  event_id: string | null;
  ngo_id: string | null;
  about: string;
  details: string;
  created_at: Date;
  answer: string | null;
  reporter: string | null;
  is_person: boolean;
  suspended: boolean;
};

const link = "inline-flex min-h-11 items-center font-medium underline underline-offset-4";

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const admin = await requireAdmin();
  const closed = (await searchParams).closed === "1";
  const reports = await asUser(admin.id, async (client) => (await client.query<Report>("select * from public.all_reports($1)", [!closed])).rows);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link href="/admin" className={link}>
        Admin
      </Link>
      <h1 className="mt-2 text-4xl tracking-tighter sm:text-5xl">{closed ? "Closed reports" : "Open reports"}</h1>
      <Link href={closed ? "/admin/reports" : "/admin/reports?closed=1"} className={`${link} mt-2`}>
        {closed ? "See the open ones" : "See the closed ones"}
      </Link>
      {!reports.length && <p className="mt-6 rounded-3xl bg-surface px-6 py-12 text-lg">There are none.</p>}
      <ul className="mt-6 space-y-4">
        {reports.map((report) => (
          <li key={report.id} className="rounded-3xl bg-surface p-5 sm:p-7">
            <h2 className="text-2xl tracking-tight">{reportKinds[report.kind]}</h2>
            {report.urgent && !closed && <p className="mt-2 inline-block rounded-full bg-error-tint px-3 py-0.5 font-semibold text-error">Urgent</p>}
            <p className="mt-2 text-muted">
              {report.reference}, {formatMoment(report.created_at)}. From {report.reporter ?? "a deleted account"}
            </p>
            <p className="mt-2 break-words">
              About{report.is_person ? " the volunteer" : ""}: <strong>{report.about}</strong>
              {report.suspended && " (suspended)"}
            </p>
            <p className="mt-3 max-w-prose break-words whitespace-pre-line">{report.details}</p>
            <div className="flex flex-wrap gap-x-6">
              {report.event_id && (
                <Link href={`/admin/events/${report.event_id}`} className={link}>
                  Open the event
                </Link>
              )}
              {report.ngo_id && (
                <Link href={`/admin/ngos/${report.ngo_id}`} className={link}>
                  Open the NGO
                </Link>
              )}
            </div>
            {report.answer ? (
              <p className="mt-3 break-words whitespace-pre-line">Our answer: {report.answer}</p>
            ) : (
              <ReportTools
                id={report.id}
                isPerson={report.is_person}
                suspended={report.suspended}
                attendanceOf={report.kind === "attendance" ? (report.event_id ?? undefined) : undefined}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
