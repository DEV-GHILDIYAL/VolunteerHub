import type { Metadata } from "next";
import Link from "next/link";
import { EventRows } from "@/components/event-rows";
import { Field, textButton } from "@/components/form";
import { NgoStatus } from "@/components/ngo-status";
import { asUser } from "@/lib/db";
import { waitingEvents } from "@/lib/event-server";
import { formatDate, kinds } from "@/lib/ngo";
import type { Ngo } from "@/lib/ngo-server";
import { waitingPictures } from "@/lib/pictures-server";
import { requireAdmin } from "@/lib/session";
import { PictureCheck, PictureQuestions } from "./picture-check";
import { Pauses } from "./pauses";

export const metadata: Metadata = { title: "Admin" };

type Row = Pick<Ngo, "id" | "legal_name" | "kind" | "state" | "status" | "can_publish"> & { submitted_at: Date };

function List({ rows }: { rows: Row[] }) {
  return (
    <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
      {rows.map((ngo) => (
        <li key={ngo.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3">
          <div className="min-w-0">
            <Link
              href={`/admin/ngos/${ngo.id}`}
              className="inline-flex min-h-11 max-w-full items-center text-lg font-medium text-primary underline underline-offset-4"
            >
              <span className="min-w-0 break-words">{ngo.legal_name}</span>
            </Link>
            <p className="text-muted">
              {kinds[ngo.kind]}, {ngo.state}. Sent {formatDate(ngo.submitted_at)}
            </p>
          </div>
          <NgoStatus status={ngo.status} canPublish={ngo.can_publish} />
        </li>
      ))}
    </ul>
  );
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const admin = await requireAdmin();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const { waiting, others, total, events, pictures, open, urgent, paused } = await asUser(admin.id, async (client) => {
    // shortcut: 100 rows each, the search finds the rest; add pages when that is not enough
    const list = async (where: string, order: string, values: string[] = []) =>
      (
        await client.query<Row>(
          `select id, legal_name, kind, state, status, submitted_at, public.ngo_can_publish(id) as can_publish
           from public.ngos where submitted_at is not null and ${where} order by submitted_at ${order} limit 100`,
          values,
        )
      ).rows;
    const count = await client.query<{ total: number }>("select count(*)::int as total from public.ngos where status = 'submitted'");
    return {
      waiting: await list("status = 'submitted'", "asc"),
      others: await list("status <> 'submitted' and strpos(lower(legal_name), lower($1)) > 0", "desc", [search]),
      total: count.rows[0]!.total,
      events: await waitingEvents(client),
      pictures: await waitingPictures(client),
      ...(await client.query<{ open: number; urgent: number }>("select count(*)::int as open, count(*) filter (where urgent)::int as urgent from public.all_reports(true)")).rows[0]!,
      paused: (await client.query<{ what: string }>("select what from public.pauses")).rows.map(({ what }) => what),
    };
  });
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl sm:text-4xl">Admin</h1>
      <p className="mt-3 flex flex-wrap gap-x-6">
        <Link href="/admin/reports" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
          Open reports: {open}
          {urgent > 0 && <span className="ml-2 rounded-full bg-error-tint px-3 py-0.5 font-semibold text-error">{urgent} urgent</span>}
        </Link>
        <Link href="/admin/log" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
          What happened lately
        </Link>
      </p>
      <h2 className="mt-10 text-2xl">Events waiting for a check</h2>
      {events.length ? (
        <div className="mt-4">
          <EventRows events={events} base="/admin/events" />
        </div>
      ) : (
        <p className="mt-2 text-muted">None are waiting.</p>
      )}
      <h2 className="mt-10 text-2xl">Pictures waiting for a check</h2>
      {pictures.length ? (
        <>
          <PictureQuestions />
          <ul className="mt-4 grid gap-8 sm:grid-cols-2">
            {pictures.map((picture) => (
              <li key={picture.id} className="min-w-0">
                <PictureCheck picture={picture} back="/admin" canApprove />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-muted">None are waiting.</p>
      )}
      <h2 className="mt-10 text-2xl">NGOs waiting for a check</h2>
      {total > waiting.length && (
        <p className="mt-2">
          {total} are waiting. These are the {waiting.length} that have waited longest.
        </p>
      )}
      {waiting.length ? <List rows={waiting} /> : <p className="mt-2 text-muted">None are waiting.</p>}
      <h2 className="mt-10 text-2xl">Other NGOs</h2>
      <form action="/admin" role="search" aria-label="NGOs" className="mt-4 flex max-w-xl flex-wrap items-end gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <Field label="Search by name" name="q" type="search" maxLength={100} required={false} defaultValue={search} />
        </div>
        <button className={textButton}>Search</button>
      </form>
      {others.length ? <List rows={others} /> : <p className="mt-4 text-muted">{search ? "No NGO has this in its name." : "There are none yet."}</p>}
      <h2 className="mt-10 text-2xl">Pause parts of the site</h2>
      <p className="mt-2 max-w-prose text-muted">For an attack or a serious mistake. People see that it is paused. Everything else keeps working, also leaving an event.</p>
      <Pauses paused={paused} />
    </div>
  );
}
