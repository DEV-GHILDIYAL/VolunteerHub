"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeDocument } from "@/app/ngo/actions";
import { Checkbox, Form, Notice, TextArea, textButton } from "@/components/form";
import { leaveTo } from "@/lib/auth-client";
import { checks, decisions, type Decision, type Status } from "@/lib/ngo";
import { review } from "../../actions";

const choices: Partial<Record<Status, Decision[]>> = {
  submitted: ["verified", "changes_requested", "rejected"],
  verified: ["suspended"],
  draft: ["suspended"],
  changes_requested: ["suspended"],
  suspended: ["reinstated"],
};

export function ReviewForm({ id, status, submittedAt }: { id: string; status: Status; submittedAt: string }) {
  const options = choices[status];
  const [decision, setDecision] = useState(options?.length === 1 ? options[0] : undefined);
  if (!options) return null;
  const good = decision === "verified" || decision === "reinstated";

  return (
    <section className="mt-10 max-w-xl">
      <h2 className="text-2xl">Your decision</h2>
      <div className="mt-4">
        <Form
          submit={decision ? decisions[decision] : "Save the decision"}
          onSubmit={async (data) => {
            const problem = await review(id, submittedAt, data);
            if (problem) return problem;
            leaveTo("/admin");
          }}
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
                  {decisions[option]}
                </label>
              ))}
            </fieldset>
          )}
          {decision === "verified" && (
            <fieldset>
              <legend className="font-medium">Tick what you have checked yourself</legend>
              {Object.entries(checks).map(([key, label]) => (
                <Checkbox key={key} name="checks" value={key} required>
                  {label}
                </Checkbox>
              ))}
            </fieldset>
          )}
          {decision && !good && (
            <TextArea label="Reason" hint="The NGO will read this. Say exactly what is wrong." name="reason" maxLength={1000} />
          )}
          {decision && (
            <TextArea
              label={good ? "Private notes" : "Private notes (optional)"}
              hint="Only admins see this. Write which record you found, and how you contacted the NGO."
              name="notes"
              maxLength={2000}
              required={good}
            />
          )}
        </Form>
      </div>
    </section>
  );
}

export function RemoveFile({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={textButton} aria-label={`Delete: ${label}`}>
        Delete
      </button>
    );
  }
  return (
    <>
      <span>Delete this file for good?</span>
      <button
        type="button"
        className={textButton}
        onClick={async () => {
          const problem = await removeDocument(id).catch(() => "We could not reach VolunteerHub. Try again.");
          setError(problem);
          if (!problem) router.refresh();
        }}
      >
        Yes, delete
      </button>
      <button type="button" onClick={() => setAsking(false)} className={textButton}>
        Keep it
      </button>
      {error && <Notice kind="error">{error}</Notice>}
    </>
  );
}
