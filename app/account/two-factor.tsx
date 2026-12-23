"use client";

import { useState } from "react";
import { encode } from "uqr";
import { Field, Form } from "@/components/form";
import { leaveTo, post } from "@/lib/auth-client";

type Setup = { totpURI: string; backupCodes: string[] };

function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 2 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code for your authenticator app" className="w-52 bg-surface">
      <path d={path} shapeRendering="crispEdges" />
    </svg>
  );
}

export function TwoFactor({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<Setup>();

  if (enabled) {
    return (
      <Form
        submit="Turn off two-factor login"
        quiet
        onSubmit={async (data) => {
          const { error } = await post("/two-factor/disable", { password: data.get("password") });
          if (error) return error;
          window.location.reload();
        }}
      >
        <Field label="Your password" name="password" type="password" autoComplete="current-password" />
      </Form>
    );
  }

  if (!setup) {
    return (
      <Form
        submit="Set up two-factor login"
        onSubmit={async (data) => {
          const { data: result, error } = await post<Setup>("/two-factor/enable", { password: data.get("password") });
          if (!result) return error;
          setSetup(result);
        }}
      >
        <Field label="Your password" name="password" type="password" autoComplete="current-password" />
      </Form>
    );
  }

  const key = new URL(setup.totpURI).searchParams.get("secret") ?? "";
  return (
    <ol className="space-y-8">
      <li>
        <h3 className="text-lg">1. Scan this with an authenticator app</h3>
        <p className="mt-1 text-muted">Google Authenticator, Microsoft Authenticator and others all work.</p>
        <div className="my-4">
          <QrCode text={setup.totpURI} />
        </div>
        <p>Cannot scan it? Type this key into the app instead:</p>
        <p className="mt-1 font-mono text-lg">{key.match(/.{1,4}/g)?.join(" ")}</p>
      </li>
      <li>
        <h3 className="text-lg">2. Save these backup codes</h3>
        <p className="mt-1 text-muted">
          If you lose your phone, a backup code is the only way in. Each works once. You will not see them again.
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg bg-subtle p-4 font-mono">
          {setup.backupCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </li>
      <li>
        <h3 className="mb-4 text-lg">3. Enter the code from the app</h3>
        <Form
          submit="Turn on two-factor login"
          onSubmit={async (data) => {
            const { error } = await post("/two-factor/verify-totp", { code: String(data.get("code")).replace(/\s/g, "") });
            if (error) return error;
            window.location.reload();
          }}
        >
          <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" />
        </Form>
      </li>
    </ol>
  );
}

export function LogOut() {
  return (
    <Form
      submit="Log out"
      quiet
      onSubmit={async () => {
        const { error } = await post("/sign-out");
        if (error) return error;
        leaveTo("/");
      }}
    />
  );
}
