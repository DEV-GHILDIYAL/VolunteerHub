"use client";

import { useState } from "react";
import { Field, Form, Notice } from "@/components/form";
import { post } from "@/lib/auth-client";

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <>
        <Notice kind="success">If that email has an account, a link is on its way.</Notice>
        <p>The link works once, for one hour. If you cannot see the email, look in spam.</p>
      </>
    );
  }
  return (
    <Form
      submit="Send the link"
      onSubmit={async (data) => {
        const { error } = await post("/request-password-reset", { email: String(data.get("email")).trim() });
        if (error) return error;
        setSent(true);
      }}
    >
      <Field label="Email" name="email" type="email" autoComplete="email" />
    </Form>
  );
}
