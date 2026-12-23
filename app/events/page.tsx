import type { Metadata } from "next";
import Link from "next/link";
import { EventCards } from "@/components/event-cards";
import { Field, Select } from "@/components/form";
import { modes, parseFilters } from "@/lib/event";
import { publicEvents } from "@/lib/event-server";
import { causes } from "@/lib/ngo";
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

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const filters = parseFilters(await searchParams);
  const [{ events, more }, session] = await Promise.all([publicEvents(filters), getSession()]);
  const { page, ...chosen } = filters;
  const picked = Object.entries(chosen).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const at = (number: number) => `/events?${new URLSearchParams([...picked, ["page", String(number)]])}`;
  const plain = !picked.length && page === 1;
  return (
    <>
      <section className="-mt-28 bg-steel pt-28 sm:-mt-20 sm:pt-20">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-10 sm:px-6 sm:pt-14">
          <h1 className="text-5xl leading-none tracking-tighter sm:text-7xl">Events</h1>
          <p className="mt-4 text-lg">Every event here is by an NGO that we have checked.</p>
          <form
            action="/events"
            role="search"
            aria-label="Events"
            className="mt-8 grid gap-4 rounded-3xl bg-surface p-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end"
          >
            <Select label="Cause" name="cause" empty="Any" required={false} options={causes.map((cause) => [cause, cause] as const)} defaultValue={filters.cause} />
            <Field label="City or town" name="city" maxLength={60} required={false} defaultValue={filters.city} />
            <Field label="From date" name="from" type="date" required={false} defaultValue={filters.from} />
            <Select label="Where" name="mode" empty="Any" required={false} options={Object.entries(modes)} defaultValue={filters.mode} />
            <button className="min-h-12 cursor-pointer rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active sm:col-span-2 lg:col-span-1">
              Show events
            </button>
          </form>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        {plain && session && <Picked userId={session.user.id} />}
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 className="text-3xl tracking-tight">{plain ? "Coming up" : "What we found"}</h2>
          {picked.length > 0 && (
            <Link href="/events" className={link}>
              Clear the filters
            </Link>
          )}
        </div>
        <div className="mt-4">
          {events.length ? (
            <EventCards events={events} />
          ) : (
            <div className="rounded-3xl bg-surface px-6 py-14">
              <h3 className="text-2xl tracking-tight">{plain ? "No events are open yet" : "No events match"}</h3>
              <p className="mt-2 max-w-prose text-muted">
                {plain ? "New ones appear here as soon as a checked NGO publishes them." : "Try another city, a wider date or any cause."}
              </p>
            </div>
          )}
        </div>
        {(page > 1 || more) && (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 1 ? <Link href={at(page - 1)} className={link}>Earlier events</Link> : <span />}
            {more && <Link href={at(page + 1)} className={link}>Later events</Link>}
          </nav>
        )}
      </div>
    </>
  );
}
