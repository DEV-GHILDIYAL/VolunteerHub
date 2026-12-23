"use client";

import { useState } from "react";
import { ContactFields } from "@/components/contact-fields";
import { Form, Notice, TextArea, textButton } from "@/components/form";
import { then } from "@/lib/auth-client";
import { joinEvent, leaveEvent } from "./actions";

export function JoinForm({ id, submit, askContacts }: { id: string; submit: string; askContacts: boolean }) {
  return (
    <Form submit={submit} onSubmit={then(`/events/${id}`, (data) => joinEvent(id, data))}>
      {askContacts && (
        <>
          <p>The NGO needs these for events in person. It sees them only once your place is confirmed, and we ask only this once.</p>
          <ContactFields />
        </>
      )}
      <TextArea label="Support you need (optional)" hint="Like step-free access or a sign language interpreter. Only this NGO sees it." name="needs" maxLength={500} rows={2} required={false} />
    </Form>
  );
}

export function LeaveButton({ id, confirmed }: { id: string; confirmed: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={textButton}>
        I can’t make it
      </button>
    );
  }
  return (
    <div>
      <p>{confirmed ? "Give up your place? If you join again later, you go to the back of the line." : "Leave the list? If you join again later, you go to the back of the line."}</p>
      <div className="flex flex-wrap gap-x-6">
        <button
          type="button"
          aria-disabled={busy}
          className={textButton}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            const problem = await leaveEvent(id).catch(() => "We could not reach VolunteerHub. Try again.");
            setBusy(false);
            if (problem) setError(problem);
            else window.location.reload();
          }}
        >
          Yes, take me off
        </button>
        <button type="button" onClick={() => setAsking(false)} className={textButton}>
          Keep it
        </button>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
