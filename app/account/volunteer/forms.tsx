"use client";

import { ContactFields } from "@/components/contact-fields";
import { Checkbox, Field, Form, Select } from "@/components/form";
import { then } from "@/lib/auth-client";
import { languages } from "@/lib/event";
import { causes, skills, states } from "@/lib/ngo";
import { dayChoices, modeChoices, type Contacts, type Likes } from "@/lib/volunteer";
import { saveLikes } from "./actions";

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

export function LikesForm({ likes, contacts }: { likes?: Likes; contacts?: Contacts }) {
  return (
    <Form submit="Save and see events" onSubmit={then("/events", saveLikes)}>
      <Field label="City or town" name="city" maxLength={60} defaultValue={likes?.city} />
      <Select label="State" name="state" options={states.map((state) => [state, state] as const)} defaultValue={likes?.state} />
      <Choices legend="Causes you care about" name="causes" options={causes} picked={likes?.causes} />
      <Select label="When you are free" name="days" options={Object.entries(dayChoices)} defaultValue={likes?.days ?? "any"} />
      <Select label="In person or online" name="mode" options={Object.entries(modeChoices)} defaultValue={likes?.mode ?? "any"} />
      <Choices legend="Languages you speak" name="languages" options={languages} picked={likes?.languages} />
      <Choices legend="Skills you can offer" name="skills" options={skills} picked={likes?.skills} />
      <section id="contacts" className="space-y-5 border-t border-line pt-6">
        <div className="space-y-2">
          <h2 className="text-2xl">Your contacts {!contacts && "(optional until you join an event in person)"}</h2>
          <p className="text-muted">An NGO sees them only when you have a confirmed place at its event, until 7 days after it.</p>
        </div>
        <ContactFields contacts={contacts} required={Boolean(contacts)} />
      </section>
    </Form>
  );
}
