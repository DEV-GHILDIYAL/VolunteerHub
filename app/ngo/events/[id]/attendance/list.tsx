"use client";

import { useId, useRef, useState } from "react";
import { Checkbox, Form, Notice } from "@/components/form";
import { leaveTo } from "@/lib/auth-client";
import { clockOf } from "@/lib/hours";
import { mark, submitList } from "./actions";

export type Person = { id: string; name: string; arrived: string; left: string; absent: boolean; done: string; locked: boolean };

const button = "min-h-11 cursor-pointer rounded-full border border-control px-4 font-semibold hover:bg-subtle";
const input = "mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-control bg-surface px-3 text-lg";

function Row({ eventId, person, onChange }: { eventId: string; person: Person; onChange: () => void }) {
  const id = useId();
  const [now, setNow] = useState(person);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<string>();
  // Leaving a field and pressing a button can save twice at once, so saves wait for each other.
  const latest = useRef(person);
  const saved = useRef(person);
  const queue = useRef(Promise.resolve());

  const edit = (change: Partial<Person>) => {
    latest.current = { ...latest.current, ...change };
    setNow(latest.current);
  };
  function save(change: Partial<Person> = {}) {
    edit(change);
    setWaiting((count) => count + 1);
    queue.current = queue.current.then(async () => {
      const next = latest.current;
      const same = next.arrived === saved.current.arrived && next.left === saved.current.left && next.absent === saved.current.absent;
      const problem = same ? undefined : await mark(eventId, person.id, next).catch(() => "We could not reach VolunteerHub. Check your internet and try again.");
      if (!problem && !same) {
        saved.current = next;
        onChange();
      }
      setError(problem);
      setWaiting((count) => count - 1);
    });
  }
  const clock = () => clockOf(new Date());

  return (
    <li className="rounded-3xl bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="min-w-0 text-xl tracking-tight break-words">{person.name}</h2>
        <p role="status" className="text-muted">
          {waiting ? "Saving" : person.locked ? "Taken back by an admin" : person.done}
        </p>
      </div>
      {!person.locked && (
        <fieldset className="mt-3 space-y-3">
          <legend className="sr-only">Attendance of {person.name}</legend>
          {now.absent ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">Did not come</span>
              <button type="button" className={button} onClick={() => save({ absent: false })}>
                Undo
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${id}-in`} className="font-medium">
                    Arrived
                  </label>
                  <input id={`${id}-in`} type="time" className={input} value={now.arrived} onChange={(e) => edit({ arrived: e.target.value })} onBlur={() => save()} />
                </div>
                <div>
                  <label htmlFor={`${id}-out`} className="font-medium">
                    Left
                  </label>
                  <input id={`${id}-out`} type="time" className={input} value={now.left} onChange={(e) => edit({ left: e.target.value })} onBlur={() => save()} />
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                {!now.arrived && (
                  <button type="button" className={button} onClick={() => save({ arrived: clock() })}>
                    Arrived now
                  </button>
                )}
                {now.arrived && !now.left && (
                  <button type="button" className={button} onClick={() => save({ left: clock() })}>
                    Left now
                  </button>
                )}
                {!now.arrived && !now.left && (
                  <button type="button" className={button} onClick={() => save({ absent: true })}>
                    Did not come
                  </button>
                )}
              </div>
            </>
          )}
        </fieldset>
      )}
      {error && (
        <div className="mt-3">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
    </li>
  );
}

export function AttendanceList({ eventId, people, canSubmit }: { eventId: string; people: Person[]; canSubmit: boolean }) {
  const [changed, setChanged] = useState(false);
  return (
    <>
      <ul className="mt-6 space-y-3">
        {people.map((person) => (
          <Row key={person.id} eventId={eventId} person={person} onChange={() => setChanged(true)} />
        ))}
      </ul>
      {canSubmit && (
        <section className="mt-10 max-w-xl space-y-4">
          <h2 className="text-2xl tracking-tight">Give the hours</h2>
          <p>
            Everyone with both times gets hours and a certificate by email. People you left empty get nothing yet. You can fix a mistake and
            submit again.
          </p>
          {changed && <p className="font-semibold">You have changes that are saved, but not submitted.</p>}
          <Form
            submit="Submit the list"
            onSubmit={async () => {
              const problem = await submitList(eventId);
              if (problem) return problem;
              leaveTo(`/ngo/events/${eventId}/attendance?submitted=1`);
            }}
          >
            <Checkbox name="accept" required>
              These people were there, and the times are true.
            </Checkbox>
          </Form>
        </section>
      )}
    </>
  );
}
