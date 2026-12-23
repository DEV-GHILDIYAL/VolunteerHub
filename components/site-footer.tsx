import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="print:hidden on-dark bg-primary text-on-primary">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <Logo />
        <ul className="flex flex-wrap gap-x-6">
          <li>
            <Link href="/ngos" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-2">
              NGOs
            </Link>
          </li>
          <li>
            <Link href="/terms" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-2">
              Terms
            </Link>
          </li>
          <li>
            <Link href="/certificates" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-2">
              Check a certificate
            </Link>
          </li>
          <li>
            <Link href="/report" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-2">
              Report a problem
            </Link>
          </li>
          <li>
            <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-2">
              Privacy
            </Link>
          </li>
        </ul>
        <p className="max-w-md text-on-primary-muted">
          In an emergency at an event, call{" "}
          <a href="tel:112" className="inline-flex min-h-11 items-center font-bold text-on-primary underline underline-offset-4">
            112
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
