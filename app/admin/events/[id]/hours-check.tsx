"use client";

import { Form, Select, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { clockOf, formatHours } from "@/lib/hours";
import type { HoursRow } from "@/lib/hours-server";
import { revokeHours } from "../../actions";

export function HoursCheck({ id, people, own }: { id: string; people: HoursRow[]; own: boolean }) {
  if (!people.length) return null;
  const given = people.filter((person) => person.minutes > 0);
  return (
    <section className="max-w-xl border-t border-line pt-8">
      <h2 className="text-2xl">Hours the NGO gave</h2>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {people.map((person) => (
          <li key={person.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
            <span className="min-w-0 font-medium break-words">{person.name}</span>
            <span className="text-muted">
              {person.arrived_at && person.left_at && `${clockOf(person.arrived_at)} to ${clockOf(person.left_at)}, `}
              {person.revoked ? "taken back" : person.status === "no_show" ? "absent" : formatHours(person.minutes)}
            </span>
          </li>
        ))}
      </ul>
      {given.length > 0 && !own && (
        <div className="mt-6">
          <h3 className="mb-3 text-xl">Take hours back</h3>
          <Form submit="Take the hours back" quiet onSubmit={then(`/admin/events/${id}`, (data) => revokeHours(id, data))}>
            <Select label="Whose hours?" name="who" options={[["everyone", "Everyone at this event"], ...given.map(({ id: person, name }) => [person, name] as const)]} />
            <TextArea label="Why?" hint="Kept in our log. The NGO cannot give these hours again." name="reason" maxLength={500} rows={3} />
          </Form>
        </div>
      )}
    </section>
  );
}
