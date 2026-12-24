import type { ReactNode } from "react";
import { formatMoment, formatWhen, joinTypes } from "@/lib/event";
import type { Event } from "@/lib/event-server";
import { Facts } from "./facts";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    children && (
      <section>
        <h2 className="text-2xl">{title}</h2>
        <p className="mt-2 max-w-prose break-words whitespace-pre-line">{children}</p>
      </section>
    )
  );
}

/** What everyone can see. The NGO's preview and the admin's check use it too, so all three look at the same thing. */
export function EventDetails({ event, panel, children }: { event: Event; panel?: ReactNode; children?: ReactNode }) {
  const rows: [string, ReactNode][] = [["When (India time)", formatWhen(event.starts_at, event.ends_at)]];
  if (event.mode === "online") rows.push(["Where", "Online. Confirmed volunteers get the link."]);
  else {
    const address = `${event.venue}, ${event.city}, ${event.state} ${event.pin}`;
    rows.push([
      "Where",
      <>
        {`${event.venue}\n${event.city}, ${event.state} ${event.pin}`}
        <a
          href={event.map_url ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="flex min-h-11 items-center text-primary underline underline-offset-4"
        >
          {event.map_url ? "Open in Google Maps" : "Find it in Google Maps"}
        </a>
      </>,
    ]);
  }
  rows.push(["Last time to join", formatMoment(event.closes_at)], ["Minimum age", event.minimum_age]);
  if (event.languages.length) rows.push(["Languages", event.languages.join(", ")]);
  // On a phone the first rows stand above the text, and people want to read about the work soon.
  const more: [string, ReactNode][] = [
    ["Cause", event.cause],
    ["Volunteers needed", event.capacity],
    ["How volunteers get a place", joinTypes[event.join_type]],
  ];
  if (event.skills.length) more.push(["Skills that help", event.skills.join(", ")]);
  if (event.questions.length) more.push(["The NGO asks when you join", event.questions.join("\n")]);
  if (event.mode === "in_person") {
    more.push(["Risks", event.risks], ["First aid", event.first_aid], ["Facilities for women", event.women_facilities]);
  }

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:gap-16">
      <aside aria-label="Key facts" className="min-w-0 space-y-6 lg:order-last">
        {panel}
        <Facts stacked rows={rows} />
      </aside>
      <div className="min-w-0 space-y-8">
        <Part title="About the event">{event.description}</Part>
        <Part title="What you will do">{event.work}</Part>
        <Part title="What to bring">{event.bring}</Part>
        <Part title="What the NGO provides">{event.provided}</Part>
        <Part title="Access for disabled people">{event.accessibility}</Part>
        <section>
          <h2 className="text-2xl">Good to know</h2>
          <Facts rows={more} />
        </section>
        {children}
      </div>
    </div>
  );
}
