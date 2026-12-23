"use client";

import Link from "next/link";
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
          hint="The NGO sees answers only in groups of five, mixed and without names. If fewer than five people answer, it sees nothing. Our admins can read every answer."
          name="comment"
          maxLength={1000}
          rows={3}
          required={false}
        />
      </Form>
      <p className="mt-4">
        Did you feel unsafe?{" "}
        <Link href={`/report?event=${id}`} className="font-medium underline underline-offset-4">
          Report it, and we answer you.
        </Link>
      </p>
    </div>
  );
}
