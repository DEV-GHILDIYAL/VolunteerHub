"use client";

import { CircleCheck, CircleX, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { removePicture } from "@/app/ngo/actions";
import { pictureKinds, type Picture, type PictureKind } from "@/lib/pictures";
import { Notice, textButton } from "./form";
import { PictureView } from "./picture";

const lost = "We could not reach VolunteerHub. Check your internet and try again.";

/** Photos from a phone are often larger than we take, and slow to send. */
async function shrink(file: File): Promise<Blob> {
  if (file.size < 1_000_000) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    // Only a PNG can be see-through.
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type === "image/png" ? "image/png" : "image/jpeg", 0.9));
    return small && small.size < file.size ? small : file;
  } catch {
    return file;
  }
}

async function send(kind: PictureKind, event: string | undefined, file: File): Promise<string | undefined> {
  const body = await shrink(file);
  if (body.size > 5 * 1024 * 1024) return "This picture is larger than 5 MB.";
  const response = await fetch(`/api/pictures?kind=${kind}${event ? `&event=${event}` : ""}`, { method: "POST", body });
  if (response.ok) return;
  return (await response.json().catch(() => null))?.error ?? "Something went wrong on our side. Try again in a minute.";
}

type Props = { kind: PictureKind; event?: string; /** All of this kind. */ pictures: Picture[]; /** The picture goes online together with its event. */ withEvent?: boolean };

export function PictureUpload({ kind, event, pictures, withEvent }: Props) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { label, hint } = pictureKinds[kind];
  const find = (state: Picture["state"]) => pictures.find((picture) => picture.state === state);
  const [waiting, live, refused] = [find("waiting"), find("live"), find("refused")];
  const shown = [
    waiting && { ...waiting, Icon: withEvent ? CircleCheck : Clock, look: withEvent ? "text-success" : "text-warning", text: withEvent ? "Saved. It goes online with the event" : "We are checking it" },
    live && { ...live, Icon: CircleCheck, look: "text-success", text: waiting ? "Online until the new one is checked" : "Online" },
  ].filter((picture) => !!picture);

  async function run(work: () => Promise<string | undefined>) {
    setBusy(true);
    setError(undefined);
    const problem = await work().catch(() => lost);
    setError(problem);
    setBusy(false);
    if (!problem) router.refresh();
  }

  return (
    <div className="space-y-3">
      <label htmlFor={id} className="block text-lg font-bold">
        {label} (optional)
      </label>
      <p id={`${id}-hint`} className="text-muted">
        {hint}
      </p>
      {shown.map(({ id: picture, Icon, look, text }) => (
        <div key={picture} className="space-y-1">
          <PictureView id={picture} kind={kind} />
          <div className="flex flex-wrap items-center gap-x-6">
            <p className={`inline-flex items-center gap-1.5 font-medium ${look}`}>
              <Icon className="size-4 shrink-0" aria-hidden="true" /> {text}
            </p>
            <button type="button" disabled={busy} onClick={() => run(() => removePicture(picture))} className={textButton} aria-label={`Remove: ${label}, ${text}`}>
              Remove
            </button>
          </div>
        </div>
      ))}
      {refused && (
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="inline-flex items-center gap-1.5 font-medium">
            <CircleX className="size-4 shrink-0" aria-hidden="true" /> We did not accept your picture
          </p>
          <p className="break-words whitespace-pre-line">{refused.reason}</p>
        </div>
      )}
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        aria-describedby={`${id}-hint`}
        onChange={(change) => {
          const picked = change.target.files?.[0];
          change.target.value = "";
          if (picked) void run(() => send(kind, event, picked));
        }}
        // The browser's own "No file chosen" would contradict the picture above.
        className="block w-full min-w-0 text-transparent file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-control file:bg-surface file:px-5 file:font-semibold file:text-ink"
      />
      <p role="status" className="font-medium empty:hidden">
        {busy && "Please wait"}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

/** Stands above every upload. */
export const PictureRules = () => (
  <p className="max-w-prose rounded-lg bg-warning-tint px-4 py-3 font-medium text-warning">
    Use only pictures that belong to you. Ask people before you show their faces, and never show the face of a child.
  </p>
);
