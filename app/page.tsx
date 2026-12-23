import { ArrowRight } from "lucide-react";
import { Bloom, BloomDefs } from "@/components/bloom";
import { CertificatePicture } from "@/components/certificate-picture";
import { EventCards } from "@/components/event-cards";
import { NgoCards } from "@/components/ngo-cards";
import { publicNgos } from "@/lib/public-server";
import { publicEvents } from "@/lib/event-server";
import { getSession } from "@/lib/session";
import Link from "next/link";

const steps = [
  { title: "Find an event", text: "Teaching, tree planting, animal care, food drives and more. Choose by cause, city and date." },
  { title: "Join it", text: "Your place is held once you are confirmed. If the event is full, you can join the waiting list." },
  { title: "Turn up and help", text: "The NGO marks when you arrive and when you leave." },
  { title: "Get your hours", text: "Confirmed time goes on your record, with a certificate for each event." },
];

const checks = [
  { title: "Registration certificate", text: "The society, trust or Section 8 company papers, compared with the public record where there is one." },
  { title: "Permission to represent", text: "A letter on the NGO’s letterhead, signed by a different office bearer." },
  { title: "A call back", text: "We contact the NGO on a number or email we found ourselves, not the one typed in the form." },
  { title: "A yearly repeat", text: "Approval lasts one year at most. After that, the NGO cannot post new events until it is checked again." },
];

// Each flower stands on the number below it, at the left edge.
const milestones = [
  { hours: 5, reward: "First Steps badge", flower: "translate(-340 320) scale(.34)" },
  { hours: 15, reward: "Milestone certificate", flower: "translate(-246 226) rotate(12) scale(.54)" },
  { hours: 30, reward: "Deep Roots badge", flower: "translate(-143 123) rotate(24) scale(.76)" },
  { hours: 50, reward: "Certificate with a place for the NGO’s signature", flower: "translate(-30 10) rotate(36)" },
];

const promises = [
  { title: "The work is described", text: "What you will do, where, for how long and what to bring." },
  { title: "Someone is in charge", text: "Every event has a named coordinator. You get their phone number once your place is confirmed." },
  { title: "Your number stays private", text: "Other volunteers never see it. An NGO sees it only once you have a confirmed place, and only until a week after the event." },
  { title: "New NGOs get a second look", text: "Until three events of an NGO have taken place, we read each one before anyone sees it. We can take down an event at any time." },
];

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const band = "py-18 lg:py-28";
const heading = "text-4xl leading-none tracking-tighter sm:text-5xl lg:text-6xl";
const pill = "inline-flex min-h-14 items-center gap-3 rounded-full px-6 text-lg font-semibold";

export default async function Home() {
  const [session, { events }, { ngos }] = await Promise.all([getSession(), publicEvents({ page: 1, open: true }), publicNgos(1, 6)]);
  return (
    <>
      <BloomDefs />

      {/* Slides up behind the header, and adds the same back as padding. More than the header needs, for large text. */}
      <section className="hero-sky relative -mt-56 overflow-hidden pt-56 sm:-mt-20 sm:pt-20 lg:min-h-[54rem]">
        <div className={`${wrap} relative z-1 pt-10 lg:pt-28`}>
          <h1 className="text-[3.375rem] leading-[0.95] tracking-tighter sm:text-7xl sm:leading-[0.95] xl:text-8xl xl:leading-[0.95]">
            Give your <br />
            time where <br />
            it <span className="text-accent-strong">counts.</span>
          </h1>
          <p className="mt-7 max-w-md text-xl leading-normal">
            For volunteers in India. We check every NGO’s registration before it can post an event. You choose where to help.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={session ? "/account" : "/sign-up"}
              className={`${pill} bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active`}
            >
              {session ? "Go to my account" : "Create your account"}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link href="/events" className={`${pill} bg-surface hover:bg-subtle`}>
              Browse events
            </Link>
          </div>
        </div>
        <Bloom
          transform="translate(20 10) rotate(-16) scale(1 .92)"
          className="-mt-5 -mb-[64%] -ml-[13%] block w-[150%] max-w-none sm:-mb-[60%] sm:-ml-[5%] sm:w-[110%] lg:absolute lg:top-0 lg:-right-[7%] lg:m-0 lg:w-[64%] lg:max-w-[62.5rem]"
        />
      </section>

      {events.length > 0 && (
        <section id="events">
          <div className={`${wrap} ${band}`}>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <h2 className={heading}>Coming up</h2>
              <Link href="/events" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
                See all events
              </Link>
            </div>
            <div className="mt-8">
              <EventCards events={events.slice(0, 3)} three />
            </div>
          </div>
        </section>
      )}

      {/* One or two would look like less than there is. */}
      {ngos.length > 2 && (
        <section id="checked-ngos" className="bg-subtle">
          <div className={`${wrap} ${band}`}>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <h2 className={heading}>NGOs we have checked</h2>
              <Link href="/ngos" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
                See all NGOs
              </Link>
            </div>
            <div className="mt-8">
              <NgoCards ngos={ngos} />
            </div>
          </div>
        </section>
      )}

      <section id="how" className="on-dark bg-primary text-on-primary">
        <div className={`${wrap} ${band}`}>
          <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
            <h2 className={heading}>From finding an event to a record of your hours</h2>
            <p className="max-w-md text-lg text-on-primary-muted">
              Only the NGO can give hours, and only for the time you were there. Anyone you show a certificate to can check
              it here.
            </p>
          </div>
          <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
            {steps.map((step, i) => (
              <li key={step.title} className={`rounded-3xl p-7 ${i === 0 ? "bg-accent text-ink" : "bg-primary-raised"}`}>
                <span aria-hidden="true" className="text-5xl leading-none font-bold tracking-tighter">
                  {i + 1}
                </span>
                <h3 className="mt-8 text-2xl tracking-tight lg:mt-20">{step.title}</h3>
                <p className={`mt-3 ${i === 0 ? "" : "text-on-primary-muted"}`}>{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-prose text-on-primary-muted">
            Coming with colleagues? Each person joins with their own account. We have no group booking yet.
          </p>
        </div>
      </section>

      <section id="ngos">
        <div className={`${wrap} ${band} grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-20`}>
          <CertificatePicture />
          <div>
            <h2 className={heading}>No checks passed, no events posted</h2>
            <p className="mt-6 text-lg text-muted">
              A registration number is public, so anyone could type one in. We also check that the person signing up
              really speaks for that NGO.
            </p>
            <dl className="mt-8 border-t border-steel">
              {checks.map((check) => (
                <div key={check.title} className="border-b border-steel py-4">
                  <dt className="text-xl font-bold tracking-tight">{check.title}</dt>
                  <dd className="mt-1 text-muted">{check.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section id="rewards" className="bg-steel">
        <div className={`${wrap} ${band}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className={heading}>What your hours earn</h2>
            <Link href="/certificates" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
              Check a certificate
            </Link>
          </div>
          <ol className="mt-6 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
            {milestones.map((milestone) => (
              <li key={milestone.hours}>
                <Bloom transform={milestone.flower} className="block w-full" />
                <p className="mt-2 text-lg font-semibold">
                  <span className="text-6xl leading-none font-bold tracking-tighter lg:text-8xl">{milestone.hours}</span> hours
                </p>
                <p className="mt-1 text-lg font-medium">{milestone.reward}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="safety" className="bg-surface">
        <div className={`${wrap} ${band} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16`}>
          <div>
            <h2 className={heading}>Safety: know what you are joining</h2>
            <p className="mt-6 text-lg">
              In danger? Call{" "}
              <a href="tel:112" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
                112
              </a>{" "}
              first. For anything else, tell us.
            </p>
            <Link href="/report" className="inline-flex min-h-11 items-center text-lg font-medium underline underline-offset-4">
              Report a problem
            </Link>
          </div>
          <dl className="grid gap-x-12 gap-y-9 sm:grid-cols-2">
            {promises.map((promise) => (
              <div key={promise.title}>
                <dt className="text-2xl leading-tight font-bold tracking-tight">{promise.title}</dt>
                <dd className="mt-2 text-lg text-muted">{promise.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="ngo-glow on-dark text-on-primary">
        <div className={`${wrap} ${band}`}>
          <h2 className="max-w-3xl text-5xl leading-none tracking-tighter sm:text-6xl lg:text-7xl">
            Run an NGO? Post your events here.
          </h2>
          <Link href="/ngo" className={`${pill} mt-9 bg-surface text-ink hover:bg-subtle`}>
            Register your NGO
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}
