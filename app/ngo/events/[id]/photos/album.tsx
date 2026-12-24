"use client";

import { CircleX, Clock, EyeOff, Globe, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Notice, textButton } from "@/components/form";
import type { Photo } from "@/lib/photos-server";
import { shrink } from "@/lib/shrink";
import { askPublic, removePhoto } from "./actions";

const lost = "We could not reach VolunteerHub. Check your internet and try again.";
const states = {
  private: { Icon: Lock, text: "Private", look: "text-muted" },
  asked: { Icon: Clock, text: "Waiting for our check", look: "text-warning" },
  public: { Icon: Globe, text: "Public", look: "text-success" },
  hidden: { Icon: EyeOff, text: "Hidden while we look at a request", look: "text-warning" },
} as const;

export function Album({ event, photos, open }: { event: string; photos: Photo[]; open: boolean }) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function add(files: File[]) {
    setError(undefined);
    let done = 0;
    // One after the other, which a slow phone line and a small server both prefer.
    for (const file of files) {
      setBusy(`Sending photo ${done + 1} of ${files.length}`);
      const problem = await (async () => {
        const body = await shrink(file);
        if (body.size > 5 * 1024 * 1024) return "It is larger than 5 MB.";
        const response = await fetch(`/api/photos?event=${event}`, { method: "POST", body });
        if (!response.ok) return (await response.json().catch(() => null))?.error ?? "Something went wrong on our side.";
      })().catch(() => lost);
      if (problem) {
        setError(`${done ? `${done} of ${files.length} photos are saved. ` : ""}“${file.name}” was not added. ${problem}`);
        break;
      }
      done++;
    }
    setBusy(undefined);
    router.refresh();
  }

  async function run(work: () => Promise<string | undefined>) {
    setBusy("Please wait");
    setError(undefined);
    const problem = await work().catch(() => lost);
    setError(problem);
    setBusy(undefined);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {open && (
        <div className="space-y-2">
          <label htmlFor={id} className="block text-lg font-bold">
            Add photos
          </label>
          <p id={`${id}-hint`} className="text-muted">
            JPG, PNG or WebP. You can choose several. {photos.length} of 50 used.
          </p>
          <input
            id={id}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={Boolean(busy)}
            aria-describedby={`${id}-hint`}
            onChange={(change) => {
              const files = [...(change.target.files ?? [])];
              change.target.value = "";
              if (files.length) void add(files);
            }}
            className="block w-full min-w-0 text-transparent file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-control file:bg-surface file:px-5 file:font-semibold file:text-ink"
          />
        </div>
      )}
      <p role="status" className="font-medium empty:hidden">
        {busy}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((photo, i) => {
          const { Icon, text, look } = states[photo.state];
          return (
            <li key={photo.id} className="min-w-0 overflow-hidden rounded-3xl bg-surface">
              {photo.state === "hidden" ? (
                <div className="aspect-4/3 bg-subtle" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- see components/picture.tsx
                <img src={`/api/photos/${photo.id}?small`} alt={`Photo ${i + 1}`} loading="lazy" decoding="async" className="aspect-4/3 w-full object-cover" />
              )}
              <div className="px-5 py-3">
                <p className={`inline-flex items-center gap-1.5 font-medium ${look}`}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" /> {text}
                </p>
                {photo.answer && (
                  <p className="mt-1 break-words whitespace-pre-line">
                    <CircleX className="mr-1.5 inline size-4" aria-hidden="true" />
                    It stays private: {photo.answer}
                  </p>
                )}
                {photo.state !== "hidden" && (
                  <div className="flex flex-wrap gap-x-5">
                    <button type="button" disabled={Boolean(busy)} className={textButton} aria-label={`${photo.state === "private" ? "Ask to make public" : "Make private"}: photo ${i + 1}`} onClick={() => run(() => askPublic(photo.id, photo.state === "private"))}>
                      {photo.state === "private" ? "Ask to make public" : "Make private"}
                    </button>
                    <button type="button" disabled={Boolean(busy)} className={textButton} aria-label={`Remove photo ${i + 1}`} onClick={() => run(() => removePhoto(photo.id))}>
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
