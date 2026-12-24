"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Form, Notice } from "@/components/form";
import { post } from "@/lib/auth-client";
import { saveName } from "./actions";

export function NameForm({ name }: { name: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-4">
      <Form
        submit="Save the name"
        quiet
        onSubmit={async (data) => {
          setSaved(false);
          const problem = await saveName(data);
          if (problem) return problem;
          setSaved(true);
          router.refresh();
        }}
      >
        <Field label="Your name" hint="NGOs see it when you join. Certificates you already have keep the old name." name="name" autoComplete="name" maxLength={80} defaultValue={name} />
      </Form>
      {saved && <Notice kind="success">Your name is saved.</Notice>}
    </div>
  );
}

export function PasswordForm() {
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-4">
      <Form
        submit="Change the password"
        quiet
        clears
        onSubmit={async (data) => {
          setSaved(false);
          const { error } = await post("/change-password", { currentPassword: data.get("current"), newPassword: data.get("new"), revokeOtherSessions: true });
          if (error) return error;
          setSaved(true);
        }}
      >
        <Field label="Your password now" name="current" type="password" autoComplete="current-password" />
        <Field label="New password" hint="At least 10 characters." name="new" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
      </Form>
      {saved && <Notice kind="success">Your password is changed. Every other device is logged out.</Notice>}
    </div>
  );
}
