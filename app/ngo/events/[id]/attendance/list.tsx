"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Checkbox, Form, Notice } from "@/components/form";
import { leaveTo } from "@/lib/auth-client";
import { clockOf, nameList } from "@/lib/hours";
import { mark, submitList, type Written } from "./actions";

export type Person = Written & { id: string; name: string; done: string; locked: boolean };
type Handle = {
  /** Someone else's entry came in place of what was typed here, and nobody submitted since. Asking clears it. */
  overtaken: () => boolean;
  /** Waits for the saves that run, and tries an unsaved value once more. Says if everything is saved. */
  flush: () => Promise<boolean>;
  unsaved: () => boolean;
  written: () => Written;
  /** Fills in the whole event for someone without any times. */
  fill: (whole: Pick<Written, "arrived" | "left">) => Promise<void>;
};

const button = "min-h-11 cursor-pointer rounded-full border border-control px-3 sm:px-4 font-semibold hover:bg-subtle";
const input = "mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-control bg-surface px-3 text-lg";
const offline = "We could not reach VolunteerHub. This is not saved yet. We try again when you submit, or when your internet is back.";

const same = (a: Written, b: Written) => a.arrived === b.arrived && a.left === b.left && a.absent === b.absent;
const isEmpty = ({ arrived, left, absent }: Written) => !arrived && !left && !absent;

function someoneElse(now: Written) {
  if (now.absent) return "Someone else changed this: did not come. That is what is saved now. Change it again if it is wrong.";
  if (isEmpty(now)) return "Someone else cleared this. Fill it in again if that is wrong.";
  const times = now.left ? `${now.arrived} to ${now.left}` : `arrived ${now.arrived}`;
  return `Someone else changed this: ${times}. That is what is saved now. Change it again if it is wrong.`;
}

type RowProps = {
  ref: Ref<Handle>;
  eventId: string;
  person: Person;
  /** The start and end as clock times, once the event is over. */
  whole?: { arrived: string; left: string };
  onEdit: (written: Written) => void;
  onSave: () => void;
};

function Row({ ref, eventId, person, whole, onEdit, onSave }: RowProps) {
  const id = useId();
  const [now, setNow] = useState<Written>(person);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<string>();
  /** The answer was no, so trying again cannot help. */
  const [refused, setRefused] = useState(false);
  // Leaving a field and pressing a button can save twice at once, so saves wait for each other.
  const latest = useRef<Written>(person);
  const saved = useRef<Written>(person);
  const queue = useRef(Promise.resolve());
  /** Sent, but no answer came. It may be saved all the same. */
  const sent = useRef<Written>(undefined);
  const lost = useRef(false);
  const beforeAbsent = useRef({ arrived: "", left: "" });

  const edit = (change: Partial<Written>) => {
    latest.current = { ...latest.current, ...change };
    setNow(latest.current);
    onEdit(latest.current);
  };
  const type = (change: Partial<Written>) => {
    setError(undefined);
    lost.current = false;
    edit(change);
  };
  async function send() {
    const next = latest.current;
    if (same(next, saved.current)) return undefined;
    setRefused(false);
    const result = await mark(eventId, person.id, { ...next, version: saved.current.version }).catch(() => undefined);
    if (!result) {
      sent.current = next;
      return offline;
    }
    if ("version" in result) {
      saved.current = { ...next, version: result.version };
      sent.current = undefined;
      onSave();
      return undefined;
    }
    if (!result.now) {
      // Already corrected while this was on its way. The message would come and go, and move the buttons under a thumb.
      if (!same(next, latest.current)) return undefined;
      setRefused(true);
      return result.problem;
    }
    saved.current = result.now;
    // What is there now came from this phone, and only the answer was lost.
    if (sent.current && same(result.now, sent.current)) {
      sent.current = undefined;
      return send();
    }
    edit(result.now);
    onSave();
    lost.current = true;
    return someoneElse(result.now);
  }
  function save(change: Partial<Written> = {}) {
    if (Object.keys(change).length) lost.current = false;
    edit(change);
    setWaiting((count) => count + 1);
    queue.current = queue.current.then(async () => {
      const had = same(latest.current, saved.current);
      const problem = await send();
      // Leaving a field that did not change keeps the message about it.
      if (problem || !had) setError(problem);
      setWaiting((count) => count - 1);
    });
    return queue.current;
  }
  const unsaved = () => !same(latest.current, saved.current);
  useImperativeHandle(ref, () => ({
    unsaved,
    overtaken: () => {
      const was = lost.current;
      lost.current = false;
      return was;
    },
    written: () => saved.current,
    fill: save,
    flush: async () => {
      await queue.current;
      if (unsaved()) await save();
      return !unsaved();
    },
  }));
  const clock = () => clockOf(new Date());
  const emptied = person.done && isEmpty(now);
  const redone = person.done && !same(now, person);

  return (
    <li className="rounded-3xl bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="min-w-0 text-xl tracking-tight break-words">{person.name}</h2>
        <p role="status" className="text-muted">
          {waiting ? "Saving" : person.locked ? "Taken back by an admin" : emptied ? `Empty now. When you submit, this is taken back: ${person.done}.` : redone ? `Changed. Submit the list again to give this. Until then: ${person.done}.` : person.done}
        </p>
      </div>
      {!person.locked && (
        <fieldset className="mt-3 space-y-3">
          <legend className="sr-only">Attendance of {person.name}</legend>
          {now.absent ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">Did not come</span>
              <button type="button" className={button} onClick={() => save({ ...beforeAbsent.current, absent: false })}>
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
                  <input id={`${id}-in`} type="time" className={input} value={now.arrived} onChange={(e) => type({ arrived: e.target.value })} onBlur={() => save()} />
                </div>
                <div>
                  <label htmlFor={`${id}-out`} className="font-medium">
                    Left
                  </label>
                  <input id={`${id}-out`} type="time" className={input} value={now.left} onChange={(e) => type({ left: e.target.value })} onBlur={() => save()} />
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                {whole && !(now.arrived && now.left) && (
                  <button type="button" className={button} onClick={() => save(whole)}>
                    Came the whole time
                  </button>
                )}
                {!whole && !now.arrived && (
                  <button type="button" className={button} onClick={() => save({ arrived: clock() })}>
                    Arrived now
                  </button>
                )}
                {!whole && now.arrived && !now.left && (
                  <button type="button" className={button} onClick={() => save({ left: clock() })}>
                    Left now
                  </button>
                )}
                <button
                  type="button"
                  className={button}
                  onClick={() => {
                    // Not from `now`: two quick taps can come before the page has drawn the first.
                    beforeAbsent.current = { arrived: latest.current.arrived, left: latest.current.left };
                    void save({ arrived: "", left: "", absent: true });
                  }}
                >
                  Did not come
                </button>
              </div>
            </>
          )}
        </fieldset>
      )}
      {error && (
        <div className="mt-3">
          <Notice kind="error">{error}</Notice>
          {refused && (
            <button
              type="button"
              className={`${button} mt-3`}
              onClick={() => {
                edit(saved.current);
                setError(undefined);
                setRefused(false);
              }}
            >
              Leave {person.name} for later
            </button>
          )}
        </div>
      )}
    </li>
  );
}

type ListProps = { eventId: string; people: Person[]; whole?: { arrived: string; left: string }; canSubmit: boolean };

export function AttendanceList({ eventId, people, whole, canSubmit }: ListProps) {
  const [changed, setChanged] = useState(false);
  const [written, setWritten] = useState<Record<string, Written>>(() => Object.fromEntries(people.map((person) => [person.id, person])));
  const rows = useRef(new Map<string, Handle>());
  const empty = people.filter((person) => !person.locked && isEmpty(written[person.id]!)).map(({ name }) => name);

  useEffect(() => {
    const all = rows.current;
    const again = () => void Promise.all([...all.values()].map((row) => row.flush()));
    const warn = (event: BeforeUnloadEvent) => {
      if ([...all.values()].some((row) => row.unsaved())) event.preventDefault();
    };
    window.addEventListener("online", again);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("online", again);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  async function submit() {
    const saved = await Promise.all(people.map((person) => rows.current.get(person.id)!.flush()));
    const names = (keep: (person: Person, index: number) => boolean) => nameList(people.filter(keep).map(({ name }) => name));
    const unsaved = names((_, i) => !saved[i]);
    if (unsaved) return `Not submitted. These people are not saved yet: ${unsaved}. Look at the message on their card. You can leave them for later there, and submit the others now.`;
    const overtaken = names(({ id }) => rows.current.get(id)!.overtaken());
    if (overtaken) return `Not submitted. Someone else changed: ${overtaken}. Look at the message on their card, then submit again.`;
    const now = Object.fromEntries(people.map(({ id }) => [id, rows.current.get(id)!.written()]));
    const staying = names(({ id, locked }) => !locked && !!now[id]!.arrived && !now[id]!.left);
    if (staying) return `Not submitted. Add when they left: ${staying}.`;
    const problem = await submitList(eventId, Object.fromEntries(people.map(({ id }) => [id, now[id]!.version])));
    if (problem) return problem;
    leaveTo(`/ngo/events/${eventId}/attendance?submitted=1`);
  }

  return (
    <>
      <ul className="mt-6 space-y-3">
        {people.map((person) => (
          <Row
            key={person.id}
            ref={(row) => {
              if (row) rows.current.set(person.id, row);
              return () => void rows.current.delete(person.id);
            }}
            eventId={eventId}
            person={person}
            whole={whole}
            onEdit={(now) => setWritten((all) => ({ ...all, [person.id]: now }))}
            onSave={() => setChanged(true)}
          />
        ))}
      </ul>
      {whole && empty.length > 1 && (
        <button type="button" className={`${button} mt-4`} onClick={() => people.forEach((person) => !person.locked && isEmpty(written[person.id]!) && void rows.current.get(person.id)?.fill(whole))}>
          {empty.length === people.length ? `All ${empty.length}` : `The other ${empty.length}`} came the whole time
        </button>
      )}
      {canSubmit && (
        <section className="mt-10 max-w-xl space-y-4">
          <h2 className="text-2xl tracking-tight">Give the hours</h2>
          <p>Everyone with both times gets hours and a certificate by email. You can fix a mistake and submit again.</p>
          {changed && <p className="font-semibold">You have changes that are saved, but not submitted.</p>}
          {empty.length > 0 && (
            <p className="rounded-2xl bg-warning-tint px-5 py-4 font-medium break-words text-warning">
              Nothing is recorded for {empty.length} {empty.length === 1 ? "person" : "people"}: {nameList(empty)}. They get no hours until you fill them in.
            </p>
          )}
          <Form submit="Submit the list" onSubmit={submit}>
            <Checkbox name="accept" required>
              These people were there, and the times are true.
            </Checkbox>
          </Form>
        </section>
      )}
    </>
  );
}
