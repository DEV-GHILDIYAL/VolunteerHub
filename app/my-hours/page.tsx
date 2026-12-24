import type { Metadata } from "next";
import Link from "next/link";
import { BloomDefs } from "@/components/bloom";
import { HourFlower } from "@/components/hour-flower";
import { dateBlock, formatMoment } from "@/lib/event";
import { formatHours, listCloses, milestones } from "@/lib/hours";
import { myMilestones, myMinutes } from "@/lib/hours-server";
import { initials } from "@/lib/pictures";
import { requireUser } from "@/lib/session";
import { myEvents } from "@/lib/volunteer-server";

export const metadata: Metadata = { title: "Your hours" };

export default async function MyHoursPage() {
  const user = await requireUser();
  const [minutes, earned, events] = await Promise.all([myMinutes(user.id), myMilestones(user.id), myEvents(user.id)]);
  const attended = events.filter((event) => event.minutes > 0);
  const now = new Date();
  const waiting = events.filter((event) => event.status === "confirmed" && event.state === "on" && event.ends_at <= now && listCloses(event) > now);
  const next = milestones.find(({ hours }) => minutes < hours * 60);
  return (
    <>
      <BloomDefs />
      <section className="hero-sky -mt-56 overflow-hidden pt-56 sm:-mt-20 sm:pt-20">
        <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 pt-8 pb-10 sm:grid-cols-[1fr_20rem] sm:px-6 sm:pb-14 lg:grid-cols-[1fr_24rem]">
          <div>
            <h1 className="text-2xl tracking-tight">Your verified hours</h1>
            <p className="mt-3 text-6xl leading-none font-bold tracking-tighter sm:text-7xl lg:text-8xl">{formatHours(minutes)}</p>
            <p className="mt-5 max-w-md text-lg">
              {next ? `${formatHours(next.hours * 60 - minutes)} more for ${next.kind === "badge" ? `the ${next.name} badge` : `your ${next.hours}-hour certificate`}.` : "You have reached every milestone. Thank you."}
            </p>
          </div>
          <HourFlower minutes={minutes} mark={initials(user.name)} className="mx-auto block w-72 sm:w-full" />
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h2 className="text-3xl tracking-tight">Milestones</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {milestones.map(({ hours, name, kind }) => {
            const reached = minutes >= hours * 60;
            const code = earned.find(({ milestone }) => milestone === hours)?.code;
            return (
              <li key={hours} className={`relative rounded-3xl p-6 ${reached ? "bg-primary text-on-primary" : "bg-surface"}`}>
                <p className="text-4xl leading-none font-bold tracking-tighter">{hours} hours</p>
                {reached && code ? (
                  <Link href={`/certificates/${code}`} className="on-dark mt-3 inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
                    Open your {hours}-hour certificate
                  </Link>
                ) : (
                  <p className="mt-3 text-lg">
                    {kind === "badge" ? `${name} badge` : "Certificate"}
                    {reached ? ", earned" : ", not yet"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {waiting.length > 0 && (
          <div className="mt-12 rounded-3xl bg-warning-tint px-6 py-5">
            <p className="font-semibold text-warning">Waiting for the NGO to record</p>
            <ul className="mt-1 space-y-1">
              {waiting.map((event) => (
                <li key={event.id} className="break-words">
                  {event.title}, until {formatMoment(listCloses(event))}
                </li>
              ))}
            </ul>
          </div>
        )}
        <h2 className="mt-12 text-3xl tracking-tight">Certificates by event</h2>
        {attended.length ? (
          <ul className="mt-4 space-y-3">
            {attended.map((event) => {
              const [day, month] = dateBlock(event.starts_at);
              return (
                <li key={event.id} className="relative flex gap-5 rounded-3xl bg-surface p-5 hover:bg-subtle sm:p-6">
                  <p className="w-14 shrink-0 text-center text-4xl leading-none font-bold tracking-tighter">
                    {day}
                    <span className="mt-1 block text-lg font-semibold tracking-tight">{month}</span>
                  </p>
                  <div className="min-w-0">
                    <h3 className="text-xl tracking-tight break-words">
                      <Link href={`/certificates/${event.code}`} className="underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline">
                        {event.title}
                      </Link>
                    </h3>
                    <p className="break-words text-muted">{event.ngo_name}</p>
                    <p className="mt-2 font-semibold">{formatHours(event.minutes)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-4 rounded-3xl bg-surface px-6 py-12">
            <p className="max-w-prose text-lg">None yet. After an event, the NGO records when you came and left, and your certificate appears here.</p>
            <Link href="/events" className="mt-5 inline-flex min-h-14 items-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover">
              Find an event
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
