import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/certificates/[code]/print-button";
import { formatWhen } from "@/lib/event";
import { myEvent } from "@/lib/event-server";
import { requireUser } from "@/lib/session";
import { volunteersOf } from "@/lib/volunteer-server";

export const metadata: Metadata = { title: "List of names" };

const cell = "border border-control px-3 py-3";

/** For a clipboard at the gate. Only names, because paper gets lost. */
export default async function PrintPage({ params }: PageProps<"/ngo/events/[id]/print">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  if (!event || event.status !== "published") notFound();
  const people = (await volunteersOf(user.id, event.id))
    .filter(({ status }) => status === "confirmed" || status === "attended" || status === "no_show")
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 print:p-0">
      <Link href={`/ngo/events/${event.id}/attendance`} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 print:hidden">
        Attendance
      </Link>
      <h1 className="mt-2 text-3xl tracking-tight break-words">{event.title}</h1>
      <p className="mt-2 text-lg">{formatWhen(event.starts_at, event.ends_at)}</p>
      {people.length ? (
        <>
          <table className="mt-6 w-full table-fixed border-collapse bg-surface text-left">
            <thead>
              <tr>
                <th scope="col" className={`${cell} w-1/2`}>
                  Name
                </th>
                <th scope="col" className={cell}>
                  Arrived
                </th>
                <th scope="col" className={cell}>
                  Left
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id} className="break-inside-avoid">
                  <th scope="row" className={`${cell} font-medium break-words`}>
                    {person.name}
                  </th>
                  <td className={cell} />
                  <td className={cell} />
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-6 print:hidden">
            <PrintButton />
          </div>
        </>
      ) : (
        <p className="mt-6 text-lg">Nobody has a confirmed place.</p>
      )}
    </div>
  );
}
