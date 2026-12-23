import { BadgeCheck, CircleAlert, Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventCards } from "@/components/event-cards";
import { Facts } from "@/components/facts";
import { isId, publicEvents, publicNgo } from "@/lib/event-server";
import { formatDate, kinds } from "@/lib/ngo";

type Props = PageProps<"/ngos/[id]">;

async function load({ params }: Props) {
  const { id } = await params;
  const ngo = isId(id) ? await publicNgo(id) : undefined;
  if (!ngo) notFound();
  return ngo;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await load(props)).legal_name };
}

export default async function NgoProfilePage(props: Props) {
  const ngo = await load(props);
  const { events, more } = await publicEvents({ page: 1, ngo: ngo.id });
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl break-words sm:text-4xl">{ngo.legal_name}</h1>
      {ngo.is_current ? (
        <p className="mt-3 flex items-center gap-1.5 text-lg font-medium text-success">
          <BadgeCheck className="size-5 shrink-0" aria-hidden="true" /> Checked by VolunteerHub on {formatDate(ngo.checked_at)}
        </p>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-lg font-medium text-warning">
          <CircleAlert className="size-5 shrink-0" aria-hidden="true" /> Our check ran out on {formatDate(ngo.verified_until)}. This NGO cannot post new events.
        </p>
      )}
      <p className="mt-6 max-w-prose text-lg break-words whitespace-pre-line">{ngo.description}</p>

      <h2 className="mt-10 text-2xl">Coming events</h2>
      <div className="mt-4">
        {events.length ? <EventCards events={events} /> : <p className="text-muted">There are none right now.</p>}
      </div>
      {more && <p className="mt-4 text-muted">These are the next {events.length}. Later ones are on the Events page.</p>}

      <h2 className="mt-10 text-2xl">Registration</h2>
      <Facts
        rows={[
          ["Type", kinds[ngo.kind]],
          ["Registration number", ngo.registration_number],
          ["Registered in", ngo.state],
          ["Darpan ID", ngo.darpan_id],
          [
            "Website",
            ngo.website && (
              <a key="website" href={ngo.website} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4">
                {ngo.website}
              </a>
            ),
          ],
          ["Causes", ngo.causes.join(", ")],
        ]}
      />
      <h2 className="mt-10 text-2xl">What we checked</h2>
      <p className="mt-2 max-w-prose">
        We compared the registration papers with the public record where there is one, and contacted the NGO to confirm that
        the person who posts here may speak for it. We do not judge how good its work is.{" "}
        <Link href="/#ngos" className="font-medium text-primary underline underline-offset-4">
          How we check NGOs
        </Link>
      </p>
      <Link href={`/report?ngo=${ngo.id}`} className="mt-6 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4">
        <Flag className="size-4" aria-hidden="true" /> Report this NGO
      </Link>
    </div>
  );
}
