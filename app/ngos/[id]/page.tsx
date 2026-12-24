import { BadgeCheck, Check, CircleAlert, Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventCards } from "@/components/event-cards";
import { Facts } from "@/components/facts";
import { NgoLogo } from "@/components/picture";
import { isId, publicEvents, publicNgo } from "@/lib/event-server";
import { formatMoment } from "@/lib/event";
import { formatDate, kinds } from "@/lib/ngo";
import { pictureUrl } from "@/lib/pictures";
import { ngoPhotos } from "@/lib/photos-server";
import { ngoPictures } from "@/lib/pictures-server";
import { eventCounts, pastEvents } from "@/lib/public-server";
import { sharePicture } from "@/lib/share";

type Props = PageProps<"/ngos/[id]">;

// Every approval needs all of these (see lib/ngo.ts), so they are true for each NGO that has this page.
const checked = [
  "The registration certificate matches the name, number, date and state that the NGO gave us.",
  "We looked for the public record. Where there is none, we saw other proof and spoke on a video call.",
  "The registration has not run out.",
  "No other NGO here uses this registration number.",
  "We contacted the NGO on a number or email that we found ourselves, and it confirmed the person who posts here.",
];

async function load({ params }: Props) {
  const { id } = await params;
  const ngo = isId(id) ? await publicNgo(id) : undefined;
  if (!ngo) notFound();
  return ngo;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id, legal_name: title } = await load(props);
  const { cover } = await ngoPictures(id);
  const description = `${title} posts volunteering events on VolunteerHub, which checked its registration.`;
  return {
    title,
    description,
    openGraph: { siteName: "VolunteerHub", type: "website", title, description, url: `/ngos/${id}`, images: [cover ? { url: pictureUrl(cover), alt: "" } : sharePicture] },
  };
}

export default async function NgoProfilePage(props: Props) {
  const ngo = await load(props);
  const [{ events, more }, { past, coming }, over, { logo, cover }, photos] = await Promise.all([
    publicEvents({ page: 1, ngo: ngo.id }),
    eventCounts(ngo.id),
    pastEvents(ngo.id),
    ngoPictures(ngo.id),
    ngoPhotos(ngo.id),
  ]);
  return (
    <div className="mx-auto max-w-6xl px-4 pt-2 pb-16 sm:px-6">
      <Link href="/ngos" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
        All NGOs
      </Link>
      <div className={`relative mt-2 overflow-hidden rounded-4xl ${cover ? "aspect-2/1 bg-subtle sm:aspect-3/1" : "ngo-glow h-36 sm:h-52"}`}>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element -- see components/picture.tsx
          <img src={pictureUrl(cover)} srcSet={`${pictureUrl(cover, true)} 800w, ${pictureUrl(cover)} 1600w`} sizes="(min-width: 1152px) 1104px, 100vw" alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      <div className="relative -mt-12 sm:-mt-14 sm:px-8 [&>:first-child]:ml-4 sm:[&>:first-child]:ml-0">
        <NgoLogo id={logo} name={ngo.legal_name} size="lg" />
        <h1 className="mt-4 max-w-4xl text-4xl leading-none tracking-tighter break-words sm:text-6xl">{ngo.legal_name}</h1>
        {ngo.is_current ? (
          <p className="mt-4 flex items-center gap-1.5 text-lg font-medium text-success">
            <BadgeCheck className="size-5 shrink-0" aria-hidden="true" /> Checked by VolunteerHub on {formatDate(ngo.checked_at)}
          </p>
        ) : (
          <p className="mt-4 flex items-center gap-1.5 text-lg font-medium text-warning">
            <CircleAlert className="size-5 shrink-0" aria-hidden="true" /> Our check ran out on {formatDate(ngo.verified_until)}. This NGO cannot post new events.
          </p>
        )}
        <ul aria-label="Causes" className="mt-4 flex flex-wrap gap-2">
          {ngo.causes.map((cause) => (
            <li key={cause} className="rounded-full bg-primary-tint px-3.5 py-1 font-semibold">
              {cause}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-10 grid gap-12 sm:px-8 lg:grid-cols-[1.6fr_1fr] lg:gap-16">
        <div className="min-w-0">
          <p className="max-w-prose text-xl leading-relaxed break-words whitespace-pre-line">{ngo.description}</p>
          <h2 className="mt-12 text-3xl tracking-tight">Coming events</h2>
          <p className="mt-1">{past ? `Events on VolunteerHub: ${past} past, ${coming} coming.` : "No past events on VolunteerHub yet."}</p>
          <div className="mt-4">
            {events.length ? <EventCards events={events} /> : <p className="text-muted">There are none right now.</p>}
          </div>
          {more && <p className="mt-4 text-muted">These are the next {events.length}. Later ones are on the Events page.</p>}
          {photos.length > 0 && (
            <>
              <h2 className="mt-12 text-3xl tracking-tight">From past events</h2>
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {photos.map(({ id, event_id }) => (
                  <li key={id}>
                    <Link href={`/events/${event_id}#photos`} className="block overflow-hidden rounded-2xl bg-subtle">
                      {/* eslint-disable-next-line @next/next/no-img-element -- see components/picture.tsx */}
                      <img src={`/api/photos/${id}?small`} alt="Photo of an event, open its page" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {over.length > 0 && (
            <>
              <h2 className="mt-12 text-3xl tracking-tight">Past events</h2>
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {over.map(({ id, title, starts_at, city }) => (
                  <li key={id} className="py-3">
                    <Link href={`/events/${id}`} className="inline-flex min-h-11 max-w-full items-center font-medium underline underline-offset-4">
                      <span className="min-w-0 break-words">{title}</span>
                    </Link>
                    <p className="text-muted">
                      {formatMoment(starts_at)}. {city ?? "Online"}.
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <aside aria-label="Registration and checks" className="min-w-0">
          <h2 className="text-2xl">Registration</h2>
          <Facts
            stacked
            rows={[
              ["Type", kinds[ngo.kind]],
              ["Registration number", ngo.registration_number],
              ["Registered in", ngo.state],
              ["Darpan ID, given by the NGO", ngo.darpan_id],
              [
                "Website",
                ngo.website && (
                  <a key="website" href={ngo.website} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4">
                    {ngo.website}
                  </a>
                ),
              ],
            ]}
          />
          <h2 className="mt-10 text-2xl">What we checked</h2>
          <p className="mt-2">On {formatDate(ngo.checked_at)}, an admin of VolunteerHub went through this list:</p>
          <ul className="mt-3 max-w-prose space-y-2.5">
            {[...checked, ...(ngo.website ? ["Its website fits the work it describes."] : [])].map((check) => (
              <li key={check} className="flex gap-2.5">
                <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" />
                {check}
              </li>
            ))}
          </ul>
          {!ngo.website && <p className="mt-3 max-w-prose">The NGO gave no website, so there was none to look at.</p>}
          <p className="mt-4 max-w-prose">
            This check {ngo.is_current ? "is" : "was"} valid until {formatDate(ngo.verified_until)}. We do not judge how good its work is.{" "}
            <Link href="/#ngos" className="font-medium text-primary underline underline-offset-4">
              How we check NGOs
            </Link>
          </p>
          <Link href={`/report?ngo=${ngo.id}`} className="mt-6 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4">
            <Flag className="size-4" aria-hidden="true" /> Report this NGO
          </Link>
        </aside>
      </div>
    </div>
  );
}
