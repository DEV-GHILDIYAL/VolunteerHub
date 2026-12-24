"use client";

import { ContactFields } from "@/components/contact-fields";
import { Form, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { joinEvent } from "./actions";

export function JoinForm({ id, submit, askContacts, questions }: { id: string; submit: string; askContacts: boolean; questions: string[] }) {
  return (
    <Form submit={submit} onSubmit={then(`/events/${id}`, (data) => joinEvent(id, data))}>
      {askContacts && (
        <>
          <p>The NGO needs these for events in person. It sees them only once your place is confirmed, and we ask only this once.</p>
          <ContactFields />
        </>
      )}
      {questions.map((question, i) => (
        <div key={question}>
          <input type="hidden" name="question" value={question} />
          <TextArea label={question} hint={i ? undefined : "The NGO asks this. Only this NGO sees your answer, and we delete it a week after the event."} name={`answer-${i}`} maxLength={500} rows={2} />
        </div>
      ))}
      <TextArea label="Support you need (optional)" hint="Like step-free access or a sign language interpreter. Only this NGO sees it." name="needs" maxLength={500} rows={2} required={false} />
    </Form>
  );
}
