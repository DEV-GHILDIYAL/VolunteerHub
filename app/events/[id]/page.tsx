import { BadgeCheck, Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EventDetails } from "@/components/event-details";
import { Facts } from "@/components/facts";
import { LeaveButton } from "@/components/leave-button";
import { EventPicture, NgoLogo } from "@/components/picture";
import { PhotoGrid } from "@/components/photos";
import { Share } from "@/components/share";
import { Standing } from "@/components/standing";
import { dateBlock, formatMoment, formatTimes, placesLeft } from "@/lib/event";
import { isId, myEvent, publicEvent, publicNgo, type Event } from "@/lib/event-server";
import { formatHours, listCloses } from "@/lib/hours";
import { formatDate } from "@/lib/ngo";
import { pictureUrl } from "@/lib/pictures";
import { photosOf } from "@/lib/photos-server";
import { getSession } from "@/lib/session";
import { sharePicture } from "@/lib/share";
import { isActive } from "@/lib/volunteer";
import { myAnswers, myContacts, myPlace } from "@/lib/volunteer-server";
import { FeedbackForm } from "./feedback";
import { JoinForm } from "./join";

type Props = PageProps<"/events/[id]">;

async function load({ params }: Props) {
  const { id } = await params;
  const event = isId(id) ? await publicEvent(id) : undefined;
  if (!event) notFound();
  return event;
}

/** "Sat 26 Dec, 8:00 am to 11:00 am, Panaji" */
function inShort({ starts_at, ends_at, city }: Event) {
  const [weekday, ...times] = formatTimes(starts_at, ends_at).split(", ");
  return `${weekday} ${dateBlock(starts_at).join(" ")}, ${times.join(", ")}, ${city ?? "Online"}`;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const event = await load(props);
  // No number of places: apps keep a preview for a long time.
  const description = `${inShort(event)}. By ${event.ngo_name}.`;
  return {
    title: event.title,
    description,
    openGraph: { siteName: "VolunteerHub", type: "website", title: event.title, description, url: `/events/${event.id}`, images: [event.picture ? { url: pictureUrl(event.picture), alt: "" } : sharePicture] },
  };
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-4 rounded-3xl bg-surface p-6">
    <h2 className="text-2xl tracking-tight">{title}</h2>
    {children}
  </section>
);

/** For 14 days after the event. */
const WrongAttendance = ({ event }: { event: Event }) =>
  event.ends_at <= new Date() &&
  new Date(event.ends_at.getTime() + 14 * 24 * 3600_000) > new Date() && (
    <Link href={`/report?event=${event.id}&kind=attendance`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
      My attendance is wrong
    </Link>
  );

async function JoinPanel({ event }: { event: Event }) {
  const now = new Date();
  const session = await getSession();
  const place = session ? await myPlace(session.user.id, event.id) : undefined;
  const over = event.ends_at <= now;

  if (session && (await myEvent(session.user.id, event.id))) {
    return (
      <Panel title="This is your event">
        {event.closes_at > now && <p>Visitors see the button to join here.</p>}
        <Link href={`/ngo/events/${event.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Go to your page of this event
        </Link>
      </Panel>
    );
  }

  if (session && place && isActive(place.status)) {
    const answers = over ? null : await myAnswers(session.user.id, event.id);
    const contacts = place.status === "confirmed" && event.mode === "in_person" && !over ? await myContacts(session.user.id) : undefined;
    return (
      <Panel title="You and this event">
        <Standing event={place} />
        {answers?.map(({ q, a }) => (
          <p key={q} className="break-words whitespace-pre-line">
            <span className="text-muted">{q}</span> {a}
          </p>
        ))}
        {place.status === "confirmed" && over && (
          <p>
            {listCloses(event) > now
              ? `Thank you for coming. The NGO can record your hours until ${formatMoment(listCloses(event))}. We will email you.`
              : "The NGO did not record any hours in time. This does not count as being absent."}
          </p>
        )}
        {place.status === "confirmed" && <WrongAttendance event={event} />}
        {place.status === "pending" && !over && <p>The NGO decides who gets a place. We will email you. If it has not answered when the event starts, you have no place.</p>}
        {place.status === "waitlisted" && !over && (
          <p>
            {event.join_type === "instant"
              ? "If a place becomes free before the last time to join, the first in line gets it. We will email you."
              : "The NGO picks someone from the list if a place becomes free. We will email you."}{" "}
            Please do not go without a confirmed place.
          </p>
        )}
        {place.coordinator_phone && (
          <Facts
            stacked
            rows={[
              ["Whom to call", `${place.coordinator_name}`],
              [
                "Phone",
                <a key="phone" href={`tel:${place.coordinator_phone}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                  {place.coordinator_phone}
                </a>,
              ],
              ...(place.meeting_url
                ? [
                    [
                      "Meeting link",
                      <a key="link" href={place.meeting_url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">
                        {place.meeting_url}
                      </a>,
                    ] as [string, ReactNode],
                  ]
                : []),
            ]}
          />
        )}
        {place.status === "confirmed" && event.starts_at > now && (
          <a href={`/events/${event.id}/calendar`} download className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            Add to your calendar
          </a>
        )}
        {contacts && (
          <p>
            The NGO can call you on {contacts.phone}.{" "}
            <Link href="/account/volunteer" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              Change the number
            </Link>
          </p>
        )}
        {event.starts_at > now && <LeaveButton id={event.id} confirmed={place.status === "confirmed"} />}
      </Panel>
    );
  }

  if (place && (place.status === "attended" || place.status === "no_show")) {
    return (
      <Panel title="You and this event">
        <Standing event={place} />
        {place.status === "attended" ? (
          <p>
            <span className="block text-5xl leading-none font-bold tracking-tighter">{formatHours(place.minutes)}</span>
            {place.minutes
              ? "counted for you. Full quarter hours count, and one day gives 6 hours at most."
              : "Less than 30 minutes inside the event’s time does not count, and one day gives 6 hours at most."}
          </p>
        ) : (
          <p>
            Were you there? Call the coordinator
            {place.coordinator_phone && (
              <>
                {" "}
                <a href={`tel:${place.coordinator_phone}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                  {place.coordinator_phone}
                </a>
              </>
            )}
            . The NGO can change its list until {formatMoment(listCloses(event))}.
          </p>
        )}
        <WrongAttendance event={event} />
        {place.code && place.minutes > 0 && (
          <Link href={`/certificates/${place.code}`} className="flex min-h-14 items-center justify-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover">
            Open your certificate
          </Link>
        )}
        {place.status === "attended" && (place.rated ? <p>Thank you for your feedback.</p> : over && <FeedbackForm id={event.id} />)}
      </Panel>
    );
  }

  const closed = over
    ? "This event is over."
    : event.starts_at <= now
      ? "This event has started."
      : event.closes_at <= now
        ? "The last time to join this event has passed."
        : place?.status === "rejected"
          ? "The NGO could not give you a place at this event."
          : undefined;
  if (closed) {
    return (
      <Panel title="Joining is closed">
        <p>{closed}</p>
        {!session && event.starts_at <= now && (
          <p>
            Were you there?{" "}
            <Link href={`/login?next=/events/${event.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              Log in
            </Link>{" "}
            to see your hours, and photos if the NGO added some.
          </p>
        )}
      </Panel>
    );
  }

  const full = event.confirmed_count >= event.capacity;
  const approval = event.join_type === "approval";
  return (
    <Panel title={placesLeft(event)}>
      {place?.status === "withdrawn" && <p className="font-medium">You left this event.</p>}
      {approval && <p>The NGO reads each request and decides who gets a place.</p>}
      {session ? (
        <JoinForm
          id={event.id}
          submit={approval ? "Ask to join" : full ? "Join the waiting list" : "Join this event"}
          askContacts={event.mode === "in_person" && !(await myContacts(session.user.id))}
          questions={event.questions}
        />
      ) : (
        <>
          <Link
            href={`/login?next=/events/${event.id}`}
            className="flex min-h-14 items-center justify-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active"
          >
            Log in to join
          </Link>
          <p>You get the coordinator’s name and phone number once your place is confirmed.</p>
          {event.mode === "in_person" && <p>To join, you need your phone number and one person we can name to the NGO for an emergency.</p>}
          <p>
            New here?{" "}
            <Link href={`/sign-up?next=/events/${event.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              Create your account
            </Link>
          </p>
        </>
      )}
    </Panel>
  );
}

export default async function EventPage(props: Props) {
  const event = await load(props);
  const ngo = await publicNgo(event.ngo_id);
  const [day, month] = dateBlock(event.starts_at);
  const over = event.status === "published" && event.starts_at <= new Date();
  const user = over ? (await getSession())?.user.id : undefined;
  const [open, mine] = over ? await Promise.all([photosOf("", event.id), user && !(await myEvent(user, event.id)) && (await myPlace(user, event.id))?.status === "attended" ? photosOf(user, event.id) : []]) : [[], []];
  const more = mine.filter(({ id }) => !open.some((photo) => photo.id === id));
  return (
    <div className="mx-auto max-w-6xl px-4 pt-2 pb-16 sm:px-6">
      <Link href="/events" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
        All events
      </Link>
      <section className="mt-2 grid overflow-hidden rounded-4xl lg:grid-cols-[1.15fr_1fr]">
        <div className="relative aspect-2/1 bg-subtle lg:order-last lg:aspect-auto">
          <EventPicture id={event.picture} cause={event.cause} large />
          <span className="absolute top-4 left-4 rounded-full bg-surface px-3.5 py-1 font-semibold">{event.cause}</span>
        </div>
        <div className="ngo-glow on-dark flex min-w-0 flex-col px-6 py-8 text-on-primary sm:px-10 sm:py-10 lg:min-h-112">
          <p className="text-7xl leading-none font-bold tracking-tighter sm:text-8xl">
            {day} <span className="text-3xl tracking-tight">{month}</span>
          </p>
          <h1 className="mt-6 text-4xl leading-none tracking-tighter break-words sm:text-6xl lg:mt-auto lg:pt-8 lg:text-5xl xl:text-6xl">{event.title}</h1>
          <p className="mt-4 text-lg break-words">
            {formatTimes(event.starts_at, event.ends_at)}. {event.city ?? "Online"}.
          </p>
          <Link href={`/ngos/${event.ngo_id}`} className="group mt-5 flex min-h-11 max-w-full items-center gap-3">
            <NgoLogo id={event.logo} name={event.ngo_name} size="md" />
            <span className="min-w-0">
              <span className="block text-lg leading-tight font-semibold break-words underline underline-offset-4 group-hover:decoration-2">{event.ngo_name}</span>
              <span className="mt-1 inline-flex items-center gap-1.5">
                <BadgeCheck className="size-4 shrink-0" aria-hidden="true" /> Checked NGO
              </span>
            </span>
          </Link>
        </div>
      </section>
      {event.status === "cancelled" && (
        <section className="mt-6 rounded-3xl bg-error-tint px-6 py-5">
          <h2 className="text-xl text-error">This event is cancelled</h2>
          {event.status_reason && <p className="mt-1 break-words whitespace-pre-line">{event.status_reason}</p>}
        </section>
      )}
      {open.length + more.length > 0 && (
        <section id="photos" className="mt-10 rounded-3xl bg-surface p-6 sm:p-7">
          <h2 className="text-2xl">Photos</h2>
          {open.length > 0 && (
            <div className="mt-4">
              <PhotoGrid photos={open} of={event.title} />
            </div>
          )}
          {more.length > 0 && (
            <>
              <p className="mt-4 mb-4 max-w-prose">You see {open.length ? "these" : "them"} because you were there. Visitors do not. Please do not pass them on without asking the people in them.</p>
              <PhotoGrid photos={more} of={event.title} />
            </>
          )}
        </section>
      )}
      <EventDetails event={event} panel={event.status === "published" && <JoinPanel event={event} />}>
        {event.status === "published" && event.starts_at > new Date() && (
          <Share text={`${event.title}\n${inShort(event)}\nBy ${event.ngo_name}`} url={`${process.env.SITE_URL}/events/${event.id}`} />
        )}
        {ngo && (
          <section className="rounded-3xl bg-surface p-6">
            <h2 className="text-2xl">Who runs it</h2>
            <div className="mt-4 flex items-center gap-4">
              <NgoLogo id={event.logo} name={ngo.legal_name} size="md" />
              <p className="min-w-0">
                <span className="block text-lg leading-tight font-bold break-words">{ngo.legal_name}</span>
                <span className="text-muted">We checked it on {formatDate(ngo.checked_at)}</span>
              </p>
            </div>
            <p className="mt-4 line-clamp-4 max-w-prose break-words">{ngo.description}</p>
            <Link href={`/ngos/${ngo.id}`} className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              Its events and what we checked
            </Link>
          </section>
        )}
        <section className="border-t border-line pt-8">
          <h2 className="text-2xl">Before you go</h2>
          <ul className="mt-2 max-w-prose list-disc space-y-2 pl-5">
            <li>The NGO runs this event. VolunteerHub checked the NGO, not the place or the work.</li>
            <li>Tell someone at home where you are going and when you will be back.</li>
            <li>Never pay to take part, and leave if something feels wrong.</li>
            <li>
              In an emergency, call{" "}
              <a href="tel:112" className="font-bold text-primary underline underline-offset-4">
                112
              </a>
              .
            </li>
          </ul>
          <Link href={`/report?event=${event.id}`} className="mt-4 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4">
            <Flag className="size-4" aria-hidden="true" /> Report this event
          </Link>
        </section>
      </EventDetails>
    </div>
  );
}
