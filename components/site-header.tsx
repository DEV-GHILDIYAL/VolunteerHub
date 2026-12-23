import Link from "next/link";
import { getSession } from "@/lib/session";
import { Logo } from "./logo";

const links = [
  { href: "/events", label: "Events" },
  { href: "/#how", label: "How it works" },
  { href: "/#safety", label: "Safety" },
];

const accountLink = "inline-flex min-h-11 items-center font-medium underline-offset-4 hover:text-primary hover:underline";

export async function SiteHeader() {
  const session = await getSession();
  const shown = session ? links.map((link) => (link.href === "/#how" ? { href: "/my-events", label: "My events" } : link)) : links;
  return (
    // The height is fixed because the home page hero slides up behind it.
    <header className="relative z-5 h-28 sm:h-20 print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 px-4 pt-3 sm:gap-x-4 sm:px-6 sm:pt-4">
        <Link href="/" className="inline-flex min-h-11 items-center sm:mr-auto">
          <Logo />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-3 sm:order-1 sm:gap-4 sm:ml-2">
          {session ? (
            <Link href="/account" className={accountLink}>
              My account
            </Link>
          ) : (
            <>
              <Link href="/login" className={accountLink}>
                Log in
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex min-h-11 items-center rounded-full bg-primary px-3.5 font-medium text-on-primary hover:bg-primary-hover sm:px-5"
              >
                Sign up
              </Link>
            </>
          )}
        </nav>
        <nav aria-label="Main" className="-mx-3 w-full sm:w-auto">
          <ul className="flex">
            {shown.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 items-center px-3 font-medium underline-offset-4 hover:text-primary hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
