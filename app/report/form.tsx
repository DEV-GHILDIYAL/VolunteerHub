"use client";

import { useState } from "react";
import { Field, Form, Notice, TextArea } from "@/components/form";
import { PhotoView } from "@/components/photos";
import { reportKinds, type ReportKind } from "@/lib/report";
import { sendReport, type Target } from "./actions";

export function ReportForm({ target, kinds, chosen, guest }: { target: Target; kinds: ReportKind[]; chosen?: ReportKind; guest: boolean }) {
  const [sent, setSent] = useState<{ reference: string; gone?: boolean }>();
  if (sent) {
    return (
      <Notice kind="success">
        <p>We have your report. Its number is {sent.reference}.</p>
        {target.photo && <p>{sent.gone ? "The photo is off the site already." : "An admin looked at this photo before and put it back, so it stays until we have looked again."}</p>}
        <p>{guest ? "An admin reads it. If you left your email, we may write to you there." : "An admin reads it and writes you an answer. We will email you."}</p>
      </Notice>
    );
  }
  return (
    <>
    {target.photo && (
      <>
        <PhotoView id={target.photo} />
        <p className="font-medium">We take the photo off the site as soon as you send this, unless an admin has looked at it before and put it back. Then an admin looks at it.</p>
      </>
    )}
    <Form
      submit={target.photo ? "Take the photo away" : "Send the report"}
      onSubmit={async (data) => {
        const result = await sendReport(target, data, guest);
        if ("error" in result) return result.error;
        setSent(result);
      }}
    >
      <fieldset>
        <legend className="font-medium">What is it about?</legend>
        {kinds.map((kind) => (
          <label key={kind} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="radio" name="kind" value={kind} required defaultChecked={kind === chosen} className="size-5 shrink-0 accent-primary" />
            {reportKinds[kind]}
          </label>
        ))}
      </fieldset>
      <TextArea label={target.photo ? "Do you want to say more? (optional)" : "What happened?"} hint={target.photo ? undefined : "When, where, and who was there. Do not send photos of children."} name="details" required={!target.photo} minLength={target.photo ? undefined : 10} maxLength={2000} rows={6} />
      {guest && <Field label="Your email (optional)" hint="Only our admins see it, in case they have a question. We delete it 90 days after they are done." name="email" type="email" autoComplete="email" maxLength={254} required={false} />}
    </Form>
    </>
  );
}
