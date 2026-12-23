"use client";

import { Form, Select, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { ratings } from "@/lib/hours";
import { giveFeedback } from "./actions";

const options = Object.entries(ratings).reverse();

export function FeedbackForm({ id }: { id: string }) {
  return (
    <div className="border-t border-line pt-5">
      <h3 className="mb-3 text-xl tracking-tight">How was it?</h3>
      <Form submit="Send feedback" quiet onSubmit={then(`/events/${id}`, (data) => giveFeedback(id, data))}>
        <Select label="Your rating" name="rating" options={options} />
        <TextArea
          label="Anything to add? (optional)"
          hint="The NGO and our admins read this without your name. At a small event the NGO may guess who wrote it."
          name="comment"
          maxLength={1000}
          rows={3}
          required={false}
        />
      </Form>
    </div>
  );
}
