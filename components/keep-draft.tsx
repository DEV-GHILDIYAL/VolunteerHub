"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { formatRecent } from "@/lib/event";
import { textButton } from "./form";

// Logging out removes everything on the device that starts with this.
const keyOf = (name: string) => `vh-draft:${name}`;
const DAYS_3 = 3 * 24 * 3600_000;
type Draft = { at: number; values: [string, string][] };

/** Call it after a good save. */
export function forgetDraft(name: string) {
  try {
    localStorage.removeItem(keyOf(name));
  } catch {
    // Some browsers block storage. Then there is no draft either.
  }
}

/** Unsent forms must not wait for the next person at this computer. */
export function forgetDrafts() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("vh-draft:")) localStorage.removeItem(key);
  } catch {
    // Then there is nothing to clear.
  }
}

function read(name: string): Draft | undefined {
  try {
    const draft = JSON.parse(localStorage.getItem(keyOf(name)) ?? "null") as Draft | null;
    if (draft && Date.now() - draft.at < DAYS_3) return draft;
  } catch {}
  forgetDraft(name);
  return undefined;
}

function fill(form: HTMLFormElement, values: Draft["values"]) {
  const fields = () => [...form.elements].filter((field) => "name" in field) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
  const has = (name: string, value: string) => values.some(([key, one]) => key === name && one === value);
  // Clicks first, because a choice can bring other fields onto the page.
  for (const field of fields()) {
    if (!(field instanceof HTMLInputElement) || (field.type !== "radio" && field.type !== "checkbox")) continue;
    const wanted = has(field.name, field.value);
    if (field.checked !== wanted && (wanted || field.type === "checkbox")) field.click();
  }
  // What was chosen must not hide in a closed part.
  for (const part of form.querySelectorAll("details")) if (part.querySelector("input:checked")) part.open = true;
  setTimeout(() => {
    for (const field of fields()) {
      const value = values.find(([key]) => key === field.name)?.[1];
      if (value !== undefined && field.type !== "radio" && field.type !== "checkbox") field.value = value;
    }
  });
}

type Props = { name: string; /** Fields that never stay on the device. */ except: string[] };

function Keeper({ name, except }: Props) {
  // It asks first, because someone else may use this phone.
  const [found, setFound] = useState(() => read(name));
  const place = useRef<HTMLDivElement>(null);
  const skipped = except.join();

  useEffect(() => {
    const form = place.current!.closest("form")!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      const values = [...new FormData(form)].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !skipped.split(",").includes(entry[0]));
      try {
        localStorage.setItem(keyOf(name), JSON.stringify({ at: Date.now(), values }));
      } catch {}
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(save, 1000);
    };
    form.addEventListener("input", wait);
    // At once, so that nothing is written after a good save has removed it.
    form.addEventListener("submit", save);
    return () => {
      clearTimeout(timer);
      form.removeEventListener("input", wait);
      form.removeEventListener("submit", save);
    };
  }, [name, skipped]);

  return (
    <div ref={place}>
      {found && (
        <section aria-label="Unfinished event" className="rounded-3xl border border-line bg-surface px-6 py-5">
          <p>You did not finish an event on {formatRecent(new Date(found.at))}. This is saved only on this device.</p>
          <div className="flex flex-wrap gap-x-6">
            <button
              type="button"
              className={textButton}
              onClick={() => {
                fill(place.current!.closest("form")!, found.values);
                setFound(undefined);
              }}
            >
              Continue with it
            </button>
            <button
              type="button"
              className={textButton}
              onClick={() => {
                forgetDraft(name);
                setFound(undefined);
              }}
            >
              Throw it away
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

const noChange = () => () => {};
/** Keeps what someone types into the form around it on this device for 3 days, so a closed tab loses nothing. */
export function KeepDraft(props: Props) {
  const ready = useSyncExternalStore(noChange, () => true, () => false);
  return ready && <Keeper {...props} />;
}
