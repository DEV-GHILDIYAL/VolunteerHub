"use client";

import { ContactFields } from "@/components/contact-fields";
import { Form, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { joinEvent } from "./actions";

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
