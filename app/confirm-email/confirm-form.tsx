"use client";

import { Field, Form } from "@/components/form";
import { leaveTo, post } from "@/lib/auth-client";
import { withNext } from "@/lib/report";

export function ConfirmForm({ token, next }: { token: string; next: string }) {
  return (
    <Form
      submit="Confirm and log in"
      onSubmit={async (data) => {
        const result = await post<{ twoFactorRedirect?: boolean }>("/confirm-email", { token, password: data.get("password") });
        if (result.code === "INVALID_EMAIL_OR_PASSWORD") {
          return "That is not the password for this account. If you did not set one, choose a new password below.";
        }
        if (!result.data) return result.error;
        // Already confirmed earlier, and now protected by a second step.
        leaveTo(result.data.twoFactorRedirect ? withNext("/login", next) : next);
      }}
    >
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
    </Form>
  );
}
