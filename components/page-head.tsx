import { ArrowLeft, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** The grey top of a page. It reaches up behind the menu. */
export const Band = ({ children, className = "", narrow }: { children: ReactNode; className?: string; narrow?: boolean }) => (
  <section className={`band -mt-56 pt-56 sm:-mt-20 sm:pt-20 ${className}`}>
    <div className={`mx-auto px-4 pt-8 pb-10 sm:px-6 sm:pt-12 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>{children}</div>
  </section>
);

type Props = {
  title: string;
  /** Where the page belongs: address and name. */
  back?: [href: string, label: string];
  intro?: ReactNode;
  /** Next to the title, like a status or the main button. */
  aside?: ReactNode;
  /** For a page that is one column. */
  narrow?: boolean;
  children: ReactNode;
};

/** The frame of every page behind the login. */
export function PageHead({ title, back, intro, aside, narrow, children }: Props) {
  return (
    <>
      <Band narrow={narrow}>
        {back && (
          <Link href={back[0]} className="mb-2 inline-flex min-h-11 max-w-full items-center gap-2 font-medium underline underline-offset-4">
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{back[1]}</span>
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h1 className="max-w-4xl min-w-0 text-4xl leading-none tracking-tighter break-words sm:text-6xl">{title}</h1>
          {aside}
        </div>
        {intro && <div className="mt-4 max-w-prose text-lg">{intro}</div>}
      </Band>
      <div className={`mx-auto px-4 py-10 sm:px-6 sm:py-12 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>{children}</div>
    </>
  );
}

export const mainButton =
  "inline-flex min-h-14 items-center justify-center rounded-full bg-primary px-7 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active";
/** A link that is one of several things to do. */
export const pill = "inline-flex min-h-11 items-center rounded-full border border-control bg-surface px-5 font-semibold hover:bg-subtle";

/** A white block with its own heading. */
export const Card = ({ title, id, children }: { title: string; id?: string; children: ReactNode }) => (
  <section id={id} className="min-w-0 space-y-4 rounded-3xl bg-surface p-6 sm:p-7">
    <h2 className="text-2xl tracking-tight">{title}</h2>
    {children}
  </section>
);

type TileProps = { href: string; Icon: LucideIcon; title: string; children?: ReactNode; /** Something waits here. */ busy?: boolean; /** A row of its own. */ wide?: boolean };

/** A large link to another page. */
export const Tile = ({ href, Icon, title, children, busy, wide }: TileProps) => (
  <li className={`group relative flex min-w-0 gap-4 rounded-3xl p-5 sm:block sm:p-6 ${wide ? "sm:col-span-2 lg:col-span-3" : ""} ${busy ? "bg-primary text-on-primary" : "bg-surface"}`}>
    <Icon className={`mt-0.5 size-7 shrink-0 ${busy ? "text-accent" : ""}`} strokeWidth={1.75} aria-hidden="true" />
    <div className="min-w-0 sm:mt-6">
      <Link
        href={href}
        className={`block text-xl leading-tight font-bold tracking-tight break-words underline-offset-4 after:absolute after:inset-0 after:rounded-3xl group-hover:underline ${busy ? "on-dark" : ""}`}
      >
        {title}
      </Link>
      {children && <p className={`mt-1 break-words ${busy ? "text-on-primary-muted" : "text-muted"}`}>{children}</p>}
    </div>
  </li>
);
export const Tiles = ({ children }: { children: ReactNode }) => <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">{children}</ul>;
