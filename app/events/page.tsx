import { ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EventCards } from "@/components/event-cards";
import { Field, Select } from "@/components/form";
import { modes, parseFilters, type Filters } from "@/lib/event";
import { publicEvents } from "@/lib/event-server";
import { causes, formatDate } from "@/lib/ngo";
import { getSession } from "@/lib/session";
import { myLikes, pickedFor } from "@/lib/volunteer-server";

export const metadata: Metadata = { title: "Events", description: "Volunteering events by NGOs that VolunteerHub has checked." };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

async function Picked({ userId }: { userId: string }) {
  const likes = await myLikes(userId);
  const events = likes ? await pickedFor(userId, likes) : [];
  if (likes && !events.length) return null;
  return (
    <section className="mb-14">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="text-3xl tracking-tight">Picked for you</h2>
        <Link href="/account/volunteer" className={link}>
          {likes ? "Change what you like" : "Tell us what you like"}
        </Link>
      </div>
      {likes ? (
        <div className="mt-4">
          <EventCards events={events} />
        </div>
      ) : (
        <p className="mt-1 max-w-prose text-muted">Give us your city and causes, and the events that fit you best appear here.</p>
      )}
    </section>
  );
}

/** What a search found, in one line. */
function found({ cause, city, mode, from, page }: Filters, count: number, more: boolean) {
  if (page > 1) return `Page ${page}`;
  const events = `${mode ? `${modes[mode as keyof typeof modes].toLowerCase()} ` : ""}${count === 1 && !more ? "event" : "events"}`;
  const rest = [cause, from && `from ${formatDate(from)}`].filter(Boolean).join(", ");
  return `${more ? `More than ${count}` : count} ${events}${city ? ` in ${city}` : ""}${rest ? `: ${rest}` : ""}`;
}

/** Nobody should leave with an empty page while there is something else to join. */
async function Nothing({ filters: { cause, city, mode, from, page } }: { filters: Filters }) {
  if (page > 1) {
    return (
      <div className="rounded-3xl bg-surface px-6 py-10">
        <h2 className="text-2xl tracking-tight">There are no more events</h2>
        <Link href="/events" className={`${link} mt-2`}>
          Back to the first ones
        </Link>
      </div>
    );
  }
  const [online, inPerson] = await Promise.all([
    mode === "in_person" ? undefined : publicEvents({ page: 1, mode: "online" }),
    publicEvents({ page: 1, mode: "in_person" }),
  ]);
  const here = city?.toLowerCase();
  const others = [
    { title: "Online, from anywhere", events: online?.events ?? [] },
    { title: "In other places", events: inPerson.events.filter((event) => !here || !event.city?.toLowerCase().startsWith(here)) },
  ].filter(({ events }) => events.length);
  const only = city && !cause && !mode && !from;
  return (
    <>
      <div className="rounded-3xl bg-surface px-6 py-8">
        <h2 className="text-2xl tracking-tight break-words">{only ? `No events in ${city} right now.` : city ? `Nothing found in ${city}.` : "No events match."}</h2>
        <p className="mt-2 max-w-prose text-muted">
          {city && "No events match your search. "}
          {others.length ? "Here are others that you can join." : "Try another city, the name of a state, a wider date or any cause."}
        </p>
        <Link href="/events" className={`${link} mt-2`}>
          Clear the filters
        </Link>
      </div>
      {others.map(({ title, events }) => (
        <section key={title} className="mt-10">
          <h2 className="text-2xl tracking-tight">{title}</h2>
          <div className="mt-4">
            <EventCards events={events.slice(0, 4)} />
          </div>
        </section>
      ))}
    </>
  );
}

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const filters = parseFilters(await searchParams);
  const [{ events, more }, session] = await Promise.all([publicEvents(filters), getSession()]);
  const { page, ...chosen } = filters;
  const picked = Object.entries(chosen).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const at = (number: number) => `/events?${new URLSearchParams([...picked, ["page", String(number)]])}`;
  const plain = !picked.length && page === 1;
  return (
    <>
      {/* Lower after a search, so that the first result is on the first screen of a phone. */}
      <section className="-mt-56 bg-steel pt-56 sm:-mt-20 sm:pt-20">
        <div className={`mx-auto max-w-6xl px-4 sm:px-6 ${plain ? "pt-10 pb-10 sm:pt-14" : "pt-3 pb-5 sm:pt-10 sm:pb-8"}`}>
          <h1 className={`leading-none tracking-tighter ${plain ? "text-5xl sm:text-7xl" : "text-4xl sm:text-6xl"}`}>Events</h1>
          {plain && <p className="mt-4 text-lg">Every event here is by an NGO that we have checked.</p>}
          <form action="/events" role="search" aria-label="Events" className={`max-w-3xl rounded-3xl bg-surface px-4 pt-4 pb-1 sm:px-6 sm:pt-5 ${plain ? "mt-8" : "mt-4"}`}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-28 flex-1">
                <Field label="City or town" name="city" maxLength={60} required={false} defaultValue={filters.city} />
              </div>
              <button className="min-h-12 cursor-pointer rounded-full bg-primary px-5 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active sm:px-7">
                Show events
              </button>
            </div>
            <details className="group" open={Boolean(filters.cause || filters.from || filters.mode)}>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1.5 font-medium underline underline-offset-4">
                More filters <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="grid gap-4 pt-1 pb-4 sm:grid-cols-3">
                <Select label="Cause" name="cause" empty="Any" required={false} options={causes.map((cause) => [cause, cause] as const)} defaultValue={filters.cause} />
                <Field label="From date" name="from" type="date" required={false} defaultValue={filters.from} />
                <Select label="Where" name="mode" empty="Any" required={false} options={Object.entries(modes)} defaultValue={filters.mode} />
              </div>
            </details>
          </form>
        </div>
      </section>
      <div className={`mx-auto max-w-6xl px-4 sm:px-6 ${plain ? "py-12" : "pt-4 pb-12 sm:pt-8"}`}>
        {plain && session && <Picked userId={session.user.id} />}
        {(plain || events.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-x-6">
            {plain ? (
              <h2 className="text-3xl tracking-tight">Coming up</h2>
            ) : (
              <h2 className="min-w-0 text-2xl tracking-tight break-words">{found(filters, events.length, more)}</h2>
            )}
            {picked.length > 0 && (
              <Link href="/events" className={link}>
                Clear the filters
              </Link>
            )}
          </div>
        )}
        <div className={plain ? "mt-4" : "mt-2"}>
          {events.length ? (
            <EventCards events={events} />
          ) : plain ? (
            <div className="rounded-3xl bg-surface px-6 py-14">
              <h3 className="text-2xl tracking-tight">No events are open yet</h3>
              <p className="mt-2 max-w-prose text-muted">New ones appear here as soon as a checked NGO publishes them.</p>
            </div>
          ) : (
            <Nothing filters={filters} />
          )}
        </div>
        {(more || (page > 1 && events.length > 0)) && (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 1 ? <Link href={at(page - 1)} className={link}>Earlier events</Link> : <span />}
            {more && <Link href={at(page + 1)} className={link}>Later events</Link>}
          </nav>
        )}
      </div>
    </>
  );
}
