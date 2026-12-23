"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Checkbox, Field, Form, Select, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { causes, kinds, states } from "@/lib/ngo";
import type { Ngo } from "@/lib/ngo-server";
import { reopen, saveContact, saveDetails, sendApplication } from "./actions";

export function DetailsForm({ ngo, today }: { ngo?: Ngo; today: string }) {
  return (
    <Form submit="Save and continue" onSubmit={then("/ngo/contact", saveDetails)}>
      <Field label="Legal name" hint="Exactly as it is on the certificate." name="legal_name" maxLength={200} defaultValue={ngo?.legal_name} />
      <Select label="Type of NGO" name="kind" options={Object.entries(kinds)} defaultValue={ngo?.kind} />
      <Field
        label="Registration number"
        hint="For a Section 8 company, this is the CIN."
        name="registration_number"
        maxLength={60}
        defaultValue={ngo?.registration_number}
      />
      <Select label="State where it is registered" name="state" options={states.map((s) => [s, s] as const)} defaultValue={ngo?.state} />
      <Field label="Registration date" name="registered_on" type="date" max={today} defaultValue={ngo?.registered_on} />
      <Field label="Expiry date (optional)" hint="Only if the certificate has one." name="expires_on" type="date" required={false} defaultValue={ngo?.expires_on ?? ""} />
      <Field
        label="NGO Darpan ID (optional)"
        hint="It makes our check quicker. Many good NGOs do not have one."
        name="darpan_id"
        maxLength={30}
        required={false}
        defaultValue={ngo?.darpan_id ?? ""}
      />
      <TextArea label="Office address" name="address" maxLength={400} rows={3} defaultValue={ngo?.address} />
      <Field label="Website (optional)" name="website" inputMode="url" maxLength={300} required={false} defaultValue={ngo?.website ?? ""} />
      <fieldset>
        <legend className="font-medium">Causes</legend>
        <p className="text-sm text-muted">Choose 1 to 5.</p>
        <div className="mt-1.5 grid gap-x-4 sm:grid-cols-2">
          {causes.map((cause) => (
            <Checkbox key={cause} name="causes" value={cause} defaultChecked={ngo?.causes.includes(cause)}>
              {cause}
            </Checkbox>
          ))}
        </div>
      </fieldset>
      <TextArea
        label="What does the NGO do?"
        hint="Two or three plain sentences, up to 600 characters."
        name="description"
        maxLength={600}
        defaultValue={ngo?.description}
      />
    </Form>
  );
}

export function ContactForm({ ngo, name }: { ngo: Ngo; name: string }) {
  return (
    <Form submit="Save and continue" onSubmit={then("/ngo/documents", saveContact)}>
      <Field label="Your full name" name="contact_name" autoComplete="name" maxLength={80} defaultValue={ngo.contact_name ?? name} />
      <Field label="Your role in the NGO" name="contact_role" maxLength={80} defaultValue={ngo.contact_role ?? ""} />
      <Field
        label="Your phone number"
        hint="Only our admins see it."
        name="contact_phone"
        type="tel"
        autoComplete="tel"
        maxLength={30}
        defaultValue={ngo.contact_phone ?? ""}
      />
      <h2 className="pt-4 text-2xl">Who handles complaints?</h2>
      <Field label="Their full name" hint="It can be you." name="complaints_name" maxLength={80} defaultValue={ngo.complaints_name ?? ""} />
      <Field label="Their email" name="complaints_email" type="email" maxLength={254} defaultValue={ngo.complaints_email ?? ""} />
    </Form>
  );
}

export function SendApplication() {
  return (
    <Form submit="Send for checking" onSubmit={then("/ngo", sendApplication)}>
      <Checkbox name="accept" required>
        I may represent this NGO, everything here is true, and the NGO accepts the{" "}
        <Link href="/terms" target="_blank" className="font-medium text-primary underline underline-offset-4">
          rules for NGOs
        </Link>
        .
      </Checkbox>
    </Form>
  );
}

export function Reopen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line pt-6">
      <p>{children}</p>
      <Form submit={label} quiet onSubmit={then("/ngo", reopen)} />
    </section>
  );
}
