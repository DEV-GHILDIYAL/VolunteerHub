"use client";

import { Field, Form } from "@/components/form";
import { leaveTo, post } from "@/lib/auth-client";

export function ResetForm({ token }: { token: string }) {
  return (
    <Form
      submit="Save new password"
      onSubmit={async (data) => {
        const { error } = await post("/reset-password", { token, newPassword: data.get("password") });
        if (error) return error;
        leaveTo("/login?reset=1");
      }}
    >
      <Field label="New password" hint="At least 10 characters." name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
    </Form>
  );
}
