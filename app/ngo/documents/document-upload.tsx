"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Notice, textButton } from "@/components/form";
import { documents, type DocumentKind } from "@/lib/ngo";
import type { NgoDocument } from "@/lib/ngo-server";
import { removeDocument } from "../actions";

const lost = "We could not reach VolunteerHub. Check your internet and try again.";

async function upload(kind: DocumentKind, file: File): Promise<string | undefined> {
  if (file.size > 5 * 1024 * 1024) return "This file is larger than 5 MB.";
  const response = await fetch(`/api/documents?kind=${kind}`, { method: "POST", body: file });
  if (response.ok) return;
  return (await response.json().catch(() => null))?.error ?? "Something went wrong on our side. Try again in a minute.";
}

export function DocumentUpload({ kind, file }: { kind: DocumentKind; file?: NgoDocument }) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { label, hint, required } = documents[kind];

  async function run(work: () => Promise<string | undefined>) {
    setBusy(true);
    setError(undefined);
    const problem = await work().catch(() => lost);
    setError(problem);
    setBusy(false);
    if (!problem) router.refresh();
  }

  return (
    <li className="space-y-2 py-5">
      <label htmlFor={id} className="font-medium">
        {label} {!required && "(optional)"}
      </label>
      <p id={`${id}-hint`} className="text-sm text-muted">
        {hint}
      </p>
      <div role="status">
        {busy ? (
          <p className="font-medium">Please wait</p>
        ) : (
          file && (
            <p className="inline-flex items-center gap-1.5 font-medium text-success">
              <CircleCheck className="size-4" aria-hidden="true" /> Uploaded
            </p>
          )
        )}
      </div>
      {file && (
        <div className="flex flex-wrap gap-x-6">
          <a href={`/api/documents/${file.id}`} download className={textButton} aria-label={`Download: ${label}`}>
            Download
          </a>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => removeDocument(file.id))}
            className={textButton}
            aria-label={`Remove: ${label}`}
          >
            Remove
          </button>
        </div>
      )}
      <input
        id={id}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        disabled={busy}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void run(() => upload(kind, picked));
        }}
        // The browser's own "No file chosen" would contradict "Uploaded" above.
        className="block w-full min-w-0 text-transparent file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-control file:bg-surface file:px-4 file:font-medium file:text-ink"
      />
      {error && <Notice kind="error">{error}</Notice>}
    </li>
  );
}
