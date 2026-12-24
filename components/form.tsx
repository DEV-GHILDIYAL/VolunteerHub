"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useId, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { loggedOut } from "@/lib/logged-out";

const noChange = () => () => {};
const button = "inline-flex min-h-14 items-center justify-center rounded-full px-6 text-lg font-semibold";
export const textButton =
  "inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4 hover:text-primary-hover";

export function Notice({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  const Icon = kind === "error" ? CircleAlert : CircleCheck;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`flex gap-3 rounded-2xl px-5 py-4 ${kind === "error" ? "bg-error-tint text-error" : "bg-success-tint text-success"}`}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 font-medium">{children}</div>
    </div>
  );
}

type FormProps = {
  submit: string;
  quiet?: boolean;
  /** Empties the form once it is sent. */
  clears?: boolean;
  /** Returns what went wrong, or nothing. */
  onSubmit: (data: FormData) => Promise<ReactNode | void>;
  children?: ReactNode;
};

/** On a phone the message can be under the edge of the screen. */
const show = (message: HTMLElement | null) => message?.scrollIntoView({ block: "nearest" });

export function Form({ submit, quiet, clears, onSubmit, children }: FormProps) {
  const [error, setError] = useState<ReactNode>();
  const [busy, setBusy] = useState(false);
  // Off until the script has loaded: a plain browser submit would not reach the login service.
  const ready = useSyncExternalStore(noChange, () => true, () => false);
  return (
    <form
      method="post"
      className="space-y-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(undefined);
        // Kept, because the event forgets its form after the first wait.
        const form = event.currentTarget;
        try {
          const problem = await onSubmit(new FormData(form));
          setError(problem || undefined);
          if (!problem && clears) form.reset();
        } catch {
          setError("We could not reach VolunteerHub. Check your internet and try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {error && (
       <div ref={show}>
        <Notice kind="error">
          {error}
          {error === loggedOut && (
            <a href="/login" target="_blank" className="flex min-h-11 items-center underline underline-offset-4">
              Log in in a new tab
            </a>
          )}
        </Notice>
       </div>
      )}
      <button
        disabled={!ready}
        aria-disabled={busy}
        className={`${button} w-full cursor-pointer ${
          quiet
            ? "border border-control bg-surface text-ink hover:bg-subtle"
            : "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active"
        }`}
      >
        {busy ? "Please wait" : submit}
      </button>
    </form>
  );
}

const control = "mt-1.5 block min-h-12 w-full min-w-0 rounded-lg border border-control bg-surface px-3 text-lg";

function Hint({ id, children }: { id: string; children?: string }) {
  return (
    children && (
      <p id={`${id}-hint`} className="text-sm text-muted">
        {children}
      </p>
    )
  );
}

export function Field({ label, hint, type, ...input }: { label: string; hint?: string } & ComponentProps<"input">) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const password = type === "password";
  return (
    <div>
      <div className="flex items-end justify-between">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        {password && (
          <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} className={`${textButton} -my-2 text-sm`}>
            {shown ? "Hide" : "Show"} password
          </button>
        )}
      </div>
      <Hint id={id}>{hint}</Hint>
      <input
        id={id}
        required
        type={password && shown ? "text" : type}
        aria-describedby={hint && `${id}-hint`}
        className={control}
        {...input}
      />
    </div>
  );
}

export function TextArea({ label, hint, ...input }: { label: string; hint?: string } & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <Hint id={id}>{hint}</Hint>
      <textarea id={id} required rows={4} aria-describedby={hint && `${id}-hint`} className={`${control} py-2`} {...input} />
    </div>
  );
}

type Options = readonly (readonly [value: string, label: string])[];

export function Select({ label, options, empty = "Choose", ...input }: { label: string; options: Options; empty?: string } & ComponentProps<"select">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <select id={id} required className={control} {...input}>
        <option value="">{empty}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Checkbox({ children, ...input }: ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
      <input type="checkbox" className="mt-1 size-5 shrink-0 accent-primary" {...input} />
      <span>{children}</span>
    </label>
  );
}
