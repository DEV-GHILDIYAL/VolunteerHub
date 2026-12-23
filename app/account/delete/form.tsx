"use client";

import { Checkbox, Field, Form } from "@/components/form";
import { forgetDrafts } from "@/components/keep-draft";
import { leaveTo } from "@/lib/auth-client";
import { deleteMine } from "./actions";

export function DeleteForm() {
  return (
    <Form
      submit="Delete my account for good"
      onSubmit={async (data) => {
        const problem = await deleteMine(data);
        if (problem) return problem;
        forgetDrafts();
        leaveTo("/goodbye");
      }}
    >
      <Field label="Your password" name="password" type="password" autoComplete="current-password" />
      <Checkbox name="sure" required>
        I know that this cannot be undone.
      </Checkbox>
    </Form>
  );
}
