"use client";

import { useState } from "react";
import { Form, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { eventDecisions, type EventDecision, type EventStatus } from "@/lib/event";
import { reviewEvent } from "../../actions";

const choices: Partial<Record<EventStatus, EventDecision[]>> = {
  submitted: ["approved", "returned"],
  published: ["suspended"],
  cancelled: ["suspended"],
  suspended: ["reinstated"],
};

/** `changing`: the event is online, and a change to it waits. */
export function EventReviewForm({ id, status, sentAt, changing }: { id: string; status: EventStatus; sentAt: string | null; changing: boolean }) {
  const options: EventDecision[] | undefined = changing ? ["approved", "returned", "suspended"] : choices[status];
  const [decision, setDecision] = useState(options?.length === 1 ? options[0] : undefined);
  if (!options) return null;
  return (
    <section className="max-w-xl border-t border-line pt-8">
      <h2 className="text-2xl">Your decision</h2>
      {(status === "submitted" || changing) && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>The place is public, not a private home.</li>
          <li>The work is clear, legal and safe for a stranger to do.</li>
          <li>Nobody has to pay, and no phone number, email or payment link is in the text.</li>
        </ul>
      )}
      <div className="mt-4">
        <Form
          submit={decision ? eventDecisions[decision] : "Save the decision"}
          onSubmit={then("/admin", (data) => reviewEvent(id, sentAt, data))}
        >
          {options.length === 1 ? (
            <input type="hidden" name="decision" value={decision} />
          ) : (
            <fieldset>
              <legend className="font-medium">What did you decide?</legend>
              {options.map((option) => (
                <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="radio"
                    name="decision"
                    value={option}
                    required
                    checked={decision === option}
                    onChange={() => setDecision(option)}
                    className="size-5 accent-primary"
                  />
                  {eventDecisions[option]}
                </label>
              ))}
            </fieldset>
          )}
          {(decision === "returned" || decision === "suspended") && (
            <TextArea label="Reason" hint="The NGO will read this. Say exactly what is wrong." name="reason" maxLength={1000} />
          )}
        </Form>
      </div>
    </section>
  );
}
