"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, Form, textButton } from "@/components/form";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { leaveTo, post } from "@/lib/auth-client";

export function LoginForm({ next }: { next: string }) {
  const enter = () => leaveTo(next);
  const [step, setStep] = useState<"password" | "code" | "backup">("password");

  if (step === "password") {
    return (
      <Form
        key="password"
        submit="Log in"
        onSubmit={async (data) => {
          const email = String(data.get("email")).trim();
          const result = await post<{ twoFactorRedirect?: boolean }>("/sign-in/email", { email, password: data.get("password") });
          if (result.code === "EMAIL_NOT_VERIFIED") {
            return (
              <>
                <p>{result.error}</p>
                <ResendConfirmation email={email} next={next} />
              </>
            );
          }
          if (!result.data) return result.error;
          if (result.data.twoFactorRedirect) setStep("code");
          else enter();
        }}
      >
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <Link href="/forgot-password" className={textButton}>
          Forgot your password?
        </Link>
      </Form>
    );
  }

  const backup = step === "backup";
  return (
    <>
      <Form
        key={step}
        submit="Continue"
        onSubmit={async (data) => {
          const code = String(data.get("code")).replace(/\s/g, "");
          const { error } = await post(backup ? "/two-factor/verify-backup-code" : "/two-factor/verify-totp", { code });
          if (error) return error;
          enter();
        }}
      >
        {backup ? (
          <Field label="Backup code" hint="One of the codes you saved. Each works once." name="code" autoComplete="off" autoFocus />
        ) : (
          <Field
            label="6-digit code"
            hint="Open your authenticator app to see it."
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
          />
        )}
      </Form>
      <button type="button" className={textButton} onClick={() => setStep(backup ? "code" : "backup")}>
        {backup ? "Use your authenticator app" : "Use a backup code instead"}
      </button>
    </>
  );
}
