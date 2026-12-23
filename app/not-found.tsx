import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <h1 className="text-4xl">This page does not exist</h1>
      <p className="mt-4 text-lg text-muted">The link may be old or mistyped.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center text-lg font-medium text-primary underline underline-offset-4">
        Go to the home page
      </Link>
    </div>
  );
}
