"use client";

import { useState } from "react";
import { Notice } from "@/components/form";
import { setPause } from "./actions";

const parts = { sign_up: "New accounts", join: "Joining events", publish: "Publishing events", upload: "Uploading NGO documents" } as const;

export function Pauses({ paused }: { paused: string[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <>
      <ul className="mt-4 divide-y divide-line rounded-3xl bg-surface px-5">
        {Object.entries(parts).map(([what, label]) => {
          const off = paused.includes(what);
          return (
            <li key={what} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <span className="text-lg font-medium">
                {label}: <span className={off ? "text-error" : "text-success"}>{off ? "paused" : "working"}</span>
              </span>
              <button
                type="button"
                aria-disabled={busy}
                aria-label={`${off ? "Start" : "Pause"} ${label.toLowerCase()}`}
                className="min-h-11 cursor-pointer rounded-full border border-control px-5 font-semibold hover:bg-subtle"
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  const problem = await setPause(what, !off).catch(() => "We could not reach VolunteerHub. Try again.");
                  setBusy(false);
                  if (problem) setError(problem);
                  else window.location.reload();
                }}
              >
                {off ? "Start again" : "Pause"}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <Notice kind="error">{error}</Notice>}
    </>
  );
}
