"use client";

import Link from "next/link";
import { useState } from "react";
import { Form, Notice, TextArea, textButton } from "@/components/form";
import { PhotoView } from "@/components/photos";
import { leaveTo, then } from "@/lib/auth-client";
import type { PhotoToCheck } from "@/lib/photos-server";
import { reviewPhoto } from "./actions";

const words = { private: "Private", asked: "The NGO wants it public", public: "Public", hidden: "Someone asked us to remove it" };

export function PhotoCheck({ photo, back }: { photo: Pick<PhotoToCheck, "id" | "state"> & Partial<PhotoToCheck>; back: string }) {
  const [asking, setAsking] = useState<"private" | "delete">();
  const [error, setError] = useState<string>();
  const now = (label: string, decision: "public" | "restore") => (
    <button
      type="button"
      className={textButton}
      onClick={async () => {
        const problem = await reviewPhoto(photo.id, decision, new FormData()).catch(() => "We could not reach VolunteerHub. Try again.");
        if (problem) setError(problem);
        else leaveTo(back);
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-2">
      <PhotoView id={photo.id} />
      <p className="font-medium">{words[photo.state]}</p>
      {photo.event_id && (
        <Link href={`/admin/events/${photo.event_id}`} className="inline-flex min-h-11 max-w-full items-center underline underline-offset-4">
          <span className="min-w-0 break-words">
            {photo.ngo_name}: {photo.event_title}
          </span>
        </Link>
      )}
      {asking ? (
        <Form submit={asking === "delete" ? "Delete the photo" : "Keep it private"} quiet onSubmit={then(back, (data) => reviewPhoto(photo.id, asking, data))}>
          <TextArea label="Reason" hint={asking === "delete" ? "For our log. This cannot be undone." : "The NGO will read this."} name="reason" maxLength={500} rows={2} />
        </Form>
      ) : (
        <div className="flex flex-wrap gap-x-6">
          {photo.state === "asked" && now("Make it public", "public")}
          {photo.state === "hidden" && now("Show it again", "restore")}
          {(photo.state === "asked" || photo.state === "public") && (
            <button type="button" className={textButton} onClick={() => setAsking("private")}>
              Keep it private
            </button>
          )}
          <button type="button" className={textButton} onClick={() => setAsking("delete")}>
            Delete it
          </button>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

export const PhotoQuestions = () => (
  <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5">
    <li>Public only without the face of a child, even if the parents agree. Hands, backs and a group from far away are fine.</li>
    <li>If someone asked us to remove a photo of themselves or their child, delete it.</li>
    <li className="font-semibold">If a photo shows the abuse of a child, do not delete, download or send it. Leave it hidden and report it at cybercrime.gov.in at once.</li>
  </ul>
);
