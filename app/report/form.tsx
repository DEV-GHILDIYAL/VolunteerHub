"use client";

import { useState } from "react";
import { Form, Notice, TextArea } from "@/components/form";
import { reportKinds, type ReportKind } from "@/lib/report";
import { sendReport, type Target } from "./actions";

export function ReportForm({ target, kinds, chosen }: { target: Target; kinds: ReportKind[]; chosen?: ReportKind }) {
  const [reference, setReference] = useState<string>();
  if (reference) {
    return (
      <Notice kind="success">
        <p>We have your report. Its number is {reference}.</p>
        <p>An admin reads it and writes you an answer. We will email you.</p>
      </Notice>
    );
  }
  return (
    <Form
      submit="Send the report"
      onSubmit={async (data) => {
        const result = await sendReport(target, data);
        if ("error" in result) return result.error;
        setReference(result.reference);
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
      <TextArea label="What happened?" hint="When, where, and who was there. Do not send photos of children." name="details" minLength={10} maxLength={2000} rows={6} />
    </Form>
  );
}
