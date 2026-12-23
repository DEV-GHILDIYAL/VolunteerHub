"use client";

import Link from "next/link";
import { useState } from "react";
import { Form, Notice, TextArea, textButton } from "@/components/form";
import { PictureView } from "@/components/picture";
import { leaveTo, then } from "@/lib/auth-client";
import { pictureKinds, type Picture, type WaitingPicture } from "@/lib/pictures";
import { reviewPicture } from "./actions";

/** One picture with what an admin can do about it. `back` is the page to show afterwards. */
export function PictureCheck({ picture, back, canApprove }: { picture: Picture & Partial<WaitingPicture>; back: string; canApprove: boolean }) {
  const [refusing, setRefusing] = useState(false);
  const [error, setError] = useState<string>();
  if (picture.state === "refused") return null;
  const { label } = pictureKinds[picture.kind];
  return (
    <div className="space-y-2">
      <PictureView id={picture.id} kind={picture.kind} />
      <p className="font-medium break-words">
        {label}: {picture.state === "live" ? "online" : "waiting"}
      </p>
      {picture.ngo_id && (
        <p>
          <Link href={picture.event_id ? `/admin/events/${picture.event_id}` : `/admin/ngos/${picture.ngo_id}`} className="inline-flex min-h-11 max-w-full items-center underline underline-offset-4">
            <span className="min-w-0 break-words">
              {picture.ngo_name}
              {picture.event_title && `: ${picture.event_title}`}
            </span>
          </Link>
        </p>
      )}
      {refusing ? (
        <Form submit="Take the picture away" quiet onSubmit={then(back, (data) => reviewPicture(picture.id, false, data))}>
          <TextArea label="Reason" hint="The NGO will read this. The picture is deleted." name="reason" maxLength={500} rows={2} />
        </Form>
      ) : (
        <div className="flex flex-wrap gap-x-6">
          {canApprove && picture.state === "waiting" && (
            <button
              type="button"
              className={textButton}
              aria-label={`Put online: ${label}`}
              onClick={async () => {
                const problem = await reviewPicture(picture.id, true, new FormData()).catch(() => "We could not reach VolunteerHub. Try again.");
                if (problem) setError(problem);
                else leaveTo(back);
              }}
            >
              Put online
            </button>
          )}
          <button type="button" className={textButton} aria-label={`Refuse: ${label}`} onClick={() => setRefusing(true)}>
            {picture.state === "live" ? "Take down" : "Refuse"}
          </button>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

/** What to look for. */
export const PictureQuestions = () => (
  <ul className="mt-2 list-disc space-y-1 pl-5">
    <li>The logo is the NGO’s own, not that of a known organisation or of the government.</li>
    <li>No face of a child, nobody hurt or shamed, nothing sexual or violent.</li>
    <li>No phone number, web address, QR code or request for money in the picture.</li>
  </ul>
);
