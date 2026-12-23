"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, Form, Notice } from "@/components/form";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { post } from "@/lib/auth-client";

export function SignUpForm({ next }: { next: string }) {
  const [sentTo, setSentTo] = useState("");

  if (sentTo) {
    return (
      <>
        <Notice kind="success">
          Check your inbox. We sent an email to <span className="break-all">{sentTo}</span>.
        </Notice>
        <p>Open the link in it and enter your password to finish. The link works for one day. If you cannot see the email, look in spam.</p>
        <ResendConfirmation email={sentTo} next={next} />
      </>
    );
  }

  return (
    <Form
      submit="Create account"
      onSubmit={async (data) => {
        const email = String(data.get("email")).trim();
        const { error } = await post("/sign-up/email", {
          name: String(data.get("name")).trim(),
          email,
          password: data.get("password"),
          dateOfBirth: data.get("dateOfBirth"),
          acceptTerms: data.get("acceptTerms") === "on",
          callbackURL: next,
        });
        if (error) return error;
        setSentTo(email);
      }}
    >
      <Field label="Full name" hint="The name you want on your certificates." name="name" autoComplete="name" maxLength={80} />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" hint="At least 10 characters." name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
      <Field label="Date of birth" hint="You must be 18 or older. We never show this to anyone." name="dateOfBirth" type="date" autoComplete="bday" />
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" name="acceptTerms" required className="mt-1 size-5 shrink-0 accent-primary" />
        <span>
          I accept the{" "}
          <Link href="/terms" target="_blank" className="font-medium text-primary underline underline-offset-4">
            terms
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" target="_blank" className="font-medium text-primary underline underline-offset-4">
            privacy notice
          </Link>
          .
        </span>
      </label>
    </Form>
  );
}
