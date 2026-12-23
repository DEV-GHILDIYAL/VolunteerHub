"use client";

import { useState } from "react";

const pill = "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-surface px-5 text-lg font-semibold hover:bg-subtle";

/** `text` is what a friend reads in WhatsApp, above the address. */
export function Share({ text, url }: { text: string; url: string }) {
  const [copied, setCopied] = useState<boolean>();
  return (
    <section id="share" className="border-t border-line pt-8">
      <h2 className="text-2xl">Bring a friend</h2>
      <p className="mt-2 max-w-prose">Send this event to someone who would like it. Each person joins with their own account.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noopener noreferrer" className={pill}>
          Send on WhatsApp
        </a>
        <button
          type="button"
          className={pill}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          Copy link
        </button>
      </div>
      <p role="status" className="mt-3 break-all empty:hidden">
        {copied === true && "Copied"}
        {copied === false && `Copy this address: ${url}`}
      </p>
    </section>
  );
}
