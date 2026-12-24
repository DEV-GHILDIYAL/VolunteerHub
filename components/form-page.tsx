import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Band } from "./page-head";

const promises = ["We check every NGO before it can post.", "Only the NGO can give hours, for the time you were there.", "It is free, and nobody may ask you for money."];

type Props = { title: string; intro?: string; /** For login and sign-up, which stand next to what the site promises. */ welcome?: boolean; children: ReactNode };

export function FormPage({ title, intro, welcome, children }: Props) {
  if (welcome) {
    return (
      <div className="mx-auto grid max-w-6xl gap-5 px-4 pt-4 pb-16 sm:px-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-4xl bg-surface p-6 sm:p-10">
          <h1 className="text-4xl leading-none tracking-tighter sm:text-5xl">{title}</h1>
          {intro && <p className="mt-3 text-lg text-muted">{intro}</p>}
          <div className="mt-8 space-y-5">{children}</div>
        </div>
        <section aria-label="What we promise" className="ngo-glow flex flex-col rounded-4xl p-8 text-on-primary sm:p-10 lg:min-h-160">
          <p className="text-4xl leading-none font-bold tracking-tighter sm:text-6xl">Give your time where it counts.</p>
          <ul className="mt-8 space-y-3 text-lg lg:mt-auto">
            {promises.map((promise) => (
              <li key={promise} className="flex max-w-sm gap-3">
                <Check className="mt-1 size-5 shrink-0" aria-hidden="true" /> {promise}
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }
  return (
    <>
      <Band narrow flower className="pb-10">
        <h1 className="max-w-4xl text-5xl leading-none tracking-tighter sm:text-7xl">{title}</h1>
        {intro && <p className="mt-4 max-w-prose text-lg">{intro}</p>}
      </Band>
      <div className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
        <div className="relative -mt-14 space-y-5 rounded-4xl bg-surface p-6 sm:p-10">{children}</div>
      </div>
    </>
  );
}
