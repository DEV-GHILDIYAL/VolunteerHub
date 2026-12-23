"use client";

import { useState } from "react";
import { ContactFields } from "@/components/contact-fields";
import { Checkbox, Field, Form, Notice, Select } from "@/components/form";
import { then } from "@/lib/auth-client";
import { languages } from "@/lib/event";
import { causes, states } from "@/lib/ngo";
import { dayChoices, modeChoices, type Contacts, type Likes } from "@/lib/volunteer";
import { saveContacts, saveLikes } from "./actions";

function Choices({ legend, name, options, picked }: { legend: string; name: string; options: readonly string[]; picked?: string[] }) {
  return (
    <fieldset>
      <legend className="font-medium">{legend} (optional)</legend>
      <p className="text-sm text-muted">Choose 5 at most.</p>
      <div className="mt-1.5 grid grid-cols-2 gap-x-4">
        {options.map((option) => (
          <Checkbox key={option} name={name} value={option} defaultChecked={picked?.includes(option)}>
            {option}
          </Checkbox>
        ))}
      </div>
    </fieldset>
  );
}

export function LikesForm({ likes }: { likes?: Likes }) {
  return (
    <Form submit="Save and see events" onSubmit={then("/events", saveLikes)}>
      <Field label="City or town" name="city" maxLength={60} defaultValue={likes?.city} />
      <Select label="State" name="state" options={states.map((state) => [state, state] as const)} defaultValue={likes?.state} />
      <Choices legend="Causes you care about" name="causes" options={causes} picked={likes?.causes} />
      <Select label="When you are free" name="days" options={Object.entries(dayChoices)} defaultValue={likes?.days ?? "any"} />
      <Select label="In person or online" name="mode" options={Object.entries(modeChoices)} defaultValue={likes?.mode ?? "any"} />
      <Choices legend="Languages you speak" name="languages" options={languages} picked={likes?.languages} />
    </Form>
  );
}

export function ContactsForm({ contacts }: { contacts?: Contacts }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <Form
        submit="Save your contacts"
        quiet
        onSubmit={async (data) => {
          setSaved(false);
          const problem = await saveContacts(data);
          setSaved(!problem);
          return problem;
        }}
      >
        <ContactFields contacts={contacts} />
      </Form>
      {saved && <Notice kind="success">Saved.</Notice>}
    </>
  );
}
