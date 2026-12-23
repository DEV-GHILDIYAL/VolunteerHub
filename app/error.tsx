"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <h1 className="text-4xl">This page could not load</h1>
      <p className="mt-4 text-lg text-muted">The problem is on our side. Try again in a minute.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex min-h-12 items-center rounded-lg bg-primary px-6 text-lg font-medium text-on-primary hover:bg-primary-hover active:bg-primary-active"
      >
        Try again
      </button>
    </div>
  );
}
