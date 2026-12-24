import { ArrowRight, CalendarDays, CircleAlert, CircleCheck, Clock, HandHeart, Heart, Landmark, ShieldCheck, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BloomDefs } from "@/components/bloom";
import { HourFlower } from "@/components/hour-flower";
import { NextEvent, NoEvent } from "@/components/next-event";
import { NgoStatus } from "@/components/ngo-status";
import { workLeft } from "@/lib/event";
import { myWork, publicEvent } from "@/lib/event-server";
import { formatHours, milestones } from "@/lib/hours";
import { myMinutes } from "@/lib/hours-server";
import { initials } from "@/lib/pictures";
import { isAdmin, requireUser, runsNgo } from "@/lib/session";
import { isActive } from "@/lib/volunteer";
import { myEvents } from "@/lib/volunteer-server";
import { NameForm, PasswordForm } from "./details";
import { Setting, SettingLink } from "./settings";
import { LogOut, TwoFactor } from "./two-factor";

export const metadata: Metadata = { title: "My account" };

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const link = "inline-flex min-h-11 items-center underline underline-offset-4";

/** A long name gets smaller letters, so it stays a name and does not become a wall. */
function nameSize(name: string) {
  const word = Math.max(...name.split(/\s+/).map((one) => one.length));
  if (word > 14 || name.length > 40) return "text-3xl leading-none sm:text-5xl";
  if (word > 9 || name.length > 22) return "text-5xl leading-none sm:text-6xl xl:text-7xl";
  return "text-6xl leading-[0.95] sm:text-7xl sm:leading-[0.95] xl:text-8xl xl:leading-[0.95]";
}

function Milestones({ minutes }: { minutes: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2 sm:gap-4">
      {milestones.map(({ hours, name, kind }, i) => {
        const before = (milestones[i - 1]?.hours ?? 0) * 60;
        const share = Math.min(1, Math.max(0, (minutes - before) / (hours * 60 - before)));
        return (
          <li key={hours}>
            <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="block h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden="true">
              <rect width={share * 100} height="8" className="fill-primary" />
            </svg>
            <p className="mt-3 text-2xl leading-none font-bold tracking-tighter sm:text-3xl">
              {hours} <span className="text-base font-semibold tracking-tight max-sm:sr-only">hours</span>
            </p>
            <p className="mt-1 font-medium max-sm:sr-only">
              {kind === "badge" ? `${name} badge` : "Certificate"}
              {share === 1 && ", earned"}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

type WayProps = { href: string; Icon: LucideIcon; title: string; children: ReactNode };

/** One line of the list of pages. A list has no holes, however many lines it has. */
const Way = ({ href, Icon, title, children }: WayProps) => (
  <li className="group relative flex flex-1 items-center gap-4 border-b border-steel py-5 first:border-t sm:gap-5">
    <Icon className="size-7 shrink-0" strokeWidth={1.75} aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <Link href={href} className="block text-xl leading-tight font-bold tracking-tight underline-offset-4 after:absolute after:inset-0 group-hover:underline sm:text-2xl">
        {title}
      </Link>
      <div className="mt-1 wrap-anywhere text-muted">{children}</div>
    </div>
    <ArrowRight className="size-6 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true" />
  </li>
);

export default async function AccountPage() {
  const user = await requireUser();
  const [ngo, admin, minutes, events] = await Promise.all([runsNgo(user.id), isAdmin(user.id), myMinutes(user.id), myEvents(user.id)]);
  const todo = ngo && workLeft([...(await myWork(user.id)).values()]);
  const enabled = Boolean(user.twoFactorEnabled);

  const now = new Date();
  const coming = events.filter((event) => event.state === "on" && isActive(event.status) && event.ends_at > now);
  const places = coming.filter(({ status }) => status === "confirmed").sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
  const event = places[0];
  const waiting = coming.filter(({ status, starts_at }) => status !== "confirmed" && starts_at > now).length;
  const next = milestones.find(({ hours }) => minutes < hours * 60);
  const since = user.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", month: "long", year: "numeric" });

  return (
    <>
      <BloomDefs />
      {/* Slides up behind the header, like the top of the home page. */}
      <section className="hero-sky relative -mt-56 overflow-hidden pt-56 sm:-mt-20 sm:pt-20">
        <div className={`${wrap} grid items-center gap-x-10 pt-8 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_29rem]`}>
          <div className="min-w-0">
            <h1 className={`${nameSize(user.name)} tracking-tighter wrap-anywhere`}>{user.name}</h1>
            <p className="mt-5 text-lg wrap-anywhere">{user.email}</p>
            <ul className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-lg font-medium">
              {admin && (
                <li className="flex items-center gap-2">
                  <ShieldCheck className="size-5 shrink-0" aria-hidden="true" /> Admin
                </li>
              )}
              {ngo && (
                <li className="flex min-w-0 gap-2">
                  <Landmark className="mt-1 size-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 wrap-anywhere">Runs {ngo.legal_name}</span>
                </li>
              )}
              <li className="flex items-center gap-2">
                <CalendarDays className="size-5 shrink-0" aria-hidden="true" /> Here since {since}
              </li>
            </ul>
            <h2 className="mt-10 text-4xl leading-none tracking-tighter sm:text-5xl lg:mt-14">{formatHours(minutes)} verified</h2>
            <p className="mt-3 max-w-md text-lg">
              {next
                ? `${formatHours(next.hours * 60 - minutes)} more for ${next.kind === "badge" ? `the ${next.name} badge` : `your ${next.hours}-hour certificate`}. ${minutes < 60 ? "Each full hour turns one petal red." : "Each red petal is one hour you gave."}`
                : "You have reached every milestone. Thank you."}
            </p>
          </div>
          <HourFlower minutes={minutes} mark={initials(user.name)} className="mx-auto mt-8 block w-full max-w-88 sm:max-w-md lg:mt-0 lg:max-w-none" />
        </div>
        <div className={`${wrap} pt-8 pb-10 sm:pb-12`}>
          <Milestones minutes={minutes} />
        </div>
      </section>

      <div className={`${wrap} py-10 sm:py-16`}>
        {todo && (
          <div className="group relative mb-5 flex items-center gap-4 rounded-4xl bg-accent p-6 sm:gap-6 sm:px-8 sm:py-7">
            <CircleAlert className="size-8 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <Link href="/ngo/events" className="block text-2xl leading-tight font-bold tracking-tighter underline-offset-4 after:absolute after:inset-0 after:rounded-4xl group-hover:underline sm:text-4xl">
                {todo}
              </Link>
              <p className="mt-1 text-lg font-medium wrap-anywhere">{ngo.legal_name}</p>
            </div>
            <ArrowRight className="size-7 shrink-0" aria-hidden="true" />
          </div>
        )}
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
          {event ? <NextEvent event={event} look={await publicEvent(event.id)} /> : <NoEvent waiting={waiting} />}
          <nav aria-label="Your pages">
            <ul className="flex h-full flex-col">
              <Way href="/my-events" Icon={CalendarDays} title="Your events">
                {[places.length && `${places.length} coming up`, waiting && `${waiting} without a place yet`].filter(Boolean).join(", ") || "Places you have, and what is over"}
              </Way>
              <Way href="/my-hours" Icon={HandHeart} title="Your hours and certificates">
                {minutes ? `${formatHours(minutes)} so far` : "They appear after your first event"}
              </Way>
              <Way href="/account/volunteer" Icon={Heart} title="What you like, and your contacts">
                Your city, causes and skills, so we can pick events
              </Way>
              {ngo?.status === "verified" && (
                <Way href="/ngo/events" Icon={CalendarDays} title="Events of your NGO">
                  Create, change and look back
                </Way>
              )}
              {ngo ? (
                <Way href="/ngo" Icon={Landmark} title="Your NGO">
                  <NgoStatus status={ngo.status} canPublish={ngo.can_publish} />
                </Way>
              ) : (
                <Way href="/ngo" Icon={Landmark} title="Register your NGO">
                  We check every NGO before it can post events
                </Way>
              )}
              {admin && (
                <Way href={enabled ? "/admin" : "#two-factor"} Icon={ShieldCheck} title="Go to the admin area">
                  {enabled ? "Checks, reports and the log" : "Set up two-factor login first"}
                </Way>
              )}
            </ul>
          </nav>
        </div>
      </div>

      <section className="bg-surface">
        <div className={`${wrap} grid gap-8 py-14 lg:grid-cols-[1fr_2.6fr] lg:gap-14 lg:py-20`}>
          <div>
            <h2 className="text-4xl leading-none tracking-tighter sm:text-5xl">Settings</h2>
            <div className="mt-6 max-w-44">
              <LogOut />
            </div>
          </div>
          <div className="border-b border-line">
            <Setting
              title="Name and email"
              does="Change"
              now={
                <>
                  <span className="block font-medium text-ink">{user.name}</span>
                  <span className="block">{user.email}</span>
                </>
              }
            >
              <NameForm name={user.name} />
            </Setting>
            <Setting title="Password" does="Change" now="A new one logs out your other devices">
              <PasswordForm />
            </Setting>
            <Setting
              id="two-factor"
              title="Two-factor login"
              does={enabled ? "Turn off" : "Set up"}
              // The admin area sends an admin without it here.
              open={admin && !enabled}
              now={
                enabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-success-tint px-3 py-0.5 font-medium text-success">
                    <CircleCheck className="size-4" aria-hidden="true" /> On
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-tint px-3 py-0.5 font-medium text-warning">
                    <Clock className="size-4" aria-hidden="true" /> Not set up
                  </span>
                )
              }
            >
              <p className="mb-5 text-muted">
                With this on, logging in also needs a code from your phone, so a stolen password is not enough. An admin who turns it off stops being an admin.
              </p>
              <TwoFactor enabled={enabled} />
            </Setting>
            <SettingLink title="Your data" now="Everything we hold about you, in one file">
              <a href="/api/my-data" download className={link}>
                Download a copy
              </a>
            </SettingLink>
            <SettingLink title="Leave for good" now="We ask you once more before anything is deleted">
              <Link href="/account/delete" className={`${link} font-medium text-muted`}>
                Delete your account
              </Link>
            </SettingLink>
          </div>
        </div>
      </section>
    </>
  );
}
