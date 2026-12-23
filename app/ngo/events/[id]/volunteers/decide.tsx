"use client";

import { useState } from "react";
import { Notice } from "@/components/form";
import { decide } from "./actions";

const button = "min-h-11 cursor-pointer rounded-full px-5 font-semibold";

export function Decide({ id, name, waiting }: { id: string; name: string; waiting: boolean }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (decision: Parameters<typeof decide>[1]) => {
    if (busy) return;
    setBusy(true);
    const problem = await decide(id, decision).catch(() => "We could not reach VolunteerHub. Try again.");
    setBusy(false);
    if (problem) setError(problem);
    else window.location.reload();
  };
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <span>Say no to {name}? They cannot ask again.</span>
            <button type="button" aria-disabled={busy} onClick={() => run("rejected")} className={`${button} bg-primary text-on-primary hover:bg-primary-hover`}>
              Yes, say no
            </button>
            <button type="button" onClick={() => setAsking(false)} className={`${button} border border-control hover:bg-subtle`}>
              Go back
            </button>
          </>
        ) : (
          <>
            <button type="button" aria-disabled={busy} aria-label={`Accept ${name}`} onClick={() => run("confirmed")} className={`${button} bg-primary text-on-primary hover:bg-primary-hover`}>
              Accept
            </button>
            {!waiting && (
              <button type="button" aria-disabled={busy} aria-label={`Waiting list for ${name}`} onClick={() => run("waitlisted")} className={`${button} border border-control hover:bg-subtle`}>
                Waiting list
              </button>
            )}
            <button type="button" aria-label={`Decline ${name}`} onClick={() => setAsking(true)} className={`${button} border border-control hover:bg-subtle`}>
              Decline
            </button>
          </>
        )}
      </div>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
