"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Checkbox, Field, Form, Notice, Select, TextArea, textButton } from "@/components/form";
import { forgetDraft, KeepDraft } from "@/components/keep-draft";
import { leaveTo, then } from "@/lib/auth-client";
import { joinTypes, languages, MAX_HOURS, modes, toIndia } from "@/lib/event";
import type { PrivateEvent } from "@/lib/event-server";
import { causes, skills, states } from "@/lib/ngo";
import { cancelEvent, deleteDraft, endEvent, publishEvent, saveEvent } from "./actions";

const same = (values: readonly string[]) => values.map((value) => [value, value] as const);

/** `opened` is the event to change. A new one starts empty, or as a copy of `event` without its times. */
type EventFormProps = { event?: PrivateEvent; opened?: { id: string; version: number }; now: string; draft?: string };

export function EventForm({ event, opened, now, draft }: EventFormProps) {
  const [mode, setMode] = useState(event?.mode ?? "in_person");
  const time = (value?: Date) => opened && value && toIndia(value);
  return (
    <Form
      submit={opened ? "Save the changes" : "Save and preview"}
      onSubmit={async (data) => {
        const result = await saveEvent(opened ?? null, data, opened ? undefined : event?.id);
        if ("error" in result) return result.error;
        if (draft) forgetDraft(draft);
        leaveTo(`/ngo/events/${result.id}${opened ? "?saved=1" : ""}`);
      }}
    >
      {draft && <KeepDraft name={draft} except={["coordinator_name", "coordinator_phone", "meeting_url"]} />}
      <Field label="Title" hint="Say what people will do, like “Clean Miramar beach”. 10 to 100 characters." name="title" minLength={10} maxLength={100} defaultValue={event?.title} />
      <Select label="Cause" name="cause" options={same(causes)} defaultValue={event?.cause} />
      <TextArea label="About the event" hint="Why it is needed and who it helps. At least 50 characters." name="description" minLength={50} maxLength={3000} rows={5} defaultValue={event?.description} />
      <TextArea label="What volunteers will do" hint="The real tasks, and how hard they are. At least 50 characters." name="work" minLength={50} maxLength={3000} rows={5} defaultValue={event?.work} />

      <h2 className="pt-4 text-2xl">When</h2>
      <p className="text-muted">All times are India time.</p>
      <Field label="Start" name="starts_at" type="datetime-local" min={now} defaultValue={time(event?.starts_at)} />
      <Field label="End" hint={`At most ${MAX_HOURS} hours after the start.`} name="ends_at" type="datetime-local" min={now} defaultValue={time(event?.ends_at)} />
      <Field
        label="Last time to join (optional)"
        hint="If you leave it empty, it is 2 hours before the start. If you move the start, this moves with it."
        name="closes_at"
        type="datetime-local"
        required={false}
        defaultValue={time(event?.closes_at)}
      />

      <h2 className="pt-4 text-2xl">Where</h2>
      <fieldset>
        <legend className="font-medium">Where is the event?</legend>
        {Object.entries(modes).map(([value, label]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name="mode"
              value={value}
              checked={mode === value}
              onChange={() => setMode(value as typeof mode)}
              className="size-5 accent-primary"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {mode === "online" ? (
        <Field label="Meeting link" hint="Only volunteers with a confirmed place will see it." name="meeting_url" type="url" maxLength={1000} defaultValue={event?.meeting_url ?? ""} />
      ) : (
        <>
          <Field label="Place" hint="Building, street and a landmark. Never a private home." name="venue" maxLength={200} defaultValue={event?.venue ?? ""} />
          <div className="grid gap-5 sm:grid-cols-2">
          <Field label="City or town" name="city" maxLength={60} defaultValue={event?.city ?? ""} />
          <Select label="State" name="state" options={same(states)} defaultValue={event?.state ?? ""} />
          </div>
          <div className="sm:w-1/2 sm:pr-2.5">
            <Field label="PIN code" name="pin" inputMode="numeric" maxLength={7} defaultValue={event?.pin ?? ""} />
          </div>
          <Field label="Google Maps link (optional)" name="map_url" type="url" maxLength={1000} required={false} defaultValue={event?.map_url ?? ""} />

          <h2 className="pt-4 text-2xl">Safety</h2>
          <TextArea label="Risks" hint="Heat, water, traffic, animals, tools. Write “None” only if that is true." name="risks" maxLength={500} rows={3} defaultValue={event?.risks ?? ""} />
          <TextArea label="First aid" hint="Who has the first aid kit, and the nearest hospital." name="first_aid" maxLength={500} rows={3} defaultValue={event?.first_aid ?? ""} />
          <TextArea label="Facilities for women" hint="Toilets, a place to change, a woman among the organisers." name="women_facilities" maxLength={500} rows={3} defaultValue={event?.women_facilities ?? ""} />
        </>
      )}

      <h2 className="pt-4 text-2xl">Volunteers</h2>
      <div className="grid items-end gap-5 sm:grid-cols-2">
        <Field label="Number of volunteers" name="capacity" type="number" min={1} max={1000} defaultValue={event?.capacity} />
        <Field label="Minimum age" hint="18 or older." name="minimum_age" type="number" min={18} max={80} defaultValue={event?.minimum_age ?? 18} />
      </div>
      <Select label="How volunteers get a place" name="join_type" options={Object.entries(joinTypes)} defaultValue={event?.join_type} />
      <details className="rounded-2xl border border-control px-4" open={Boolean(event?.languages.length)}>
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 font-medium">
          Languages (optional) <ChevronDown className="size-5 shrink-0" aria-hidden="true" />
        </summary>
        <fieldset className="pb-4">
          <legend className="sr-only">Languages (optional)</legend>
          <p className="text-sm text-muted">Only if volunteers need to speak them. Choose 5 at most.</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-4">
            {languages.map((language) => (
              <Checkbox key={language} name="languages" value={language} defaultChecked={event?.languages.includes(language)}>
                {language}
              </Checkbox>
            ))}
          </div>
        </fieldset>
      </details>
      <details className="rounded-2xl border border-control px-4" open={Boolean(event?.skills.length)}>
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 font-medium">
          Skills that help (optional) <ChevronDown className="size-5 shrink-0" aria-hidden="true" />
        </summary>
        <fieldset className="pb-4">
          <legend className="sr-only">Skills that help (optional)</legend>
          <p className="text-sm text-muted">People who have them see your event first. Others can join too. Choose 5 at most.</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-4">
            {skills.map((skill) => (
              <Checkbox key={skill} name="skills" value={skill} defaultChecked={event?.skills.includes(skill)}>
                {skill}
              </Checkbox>
            ))}
          </div>
        </fieldset>
      </details>
      <TextArea label="What to bring (optional)" name="bring" maxLength={500} rows={3} required={false} defaultValue={event?.bring ?? ""} />
      <TextArea label="What you provide (optional)" hint="Food, water, gloves, travel money." name="provided" maxLength={500} rows={3} required={false} defaultValue={event?.provided ?? ""} />
      <TextArea label="Access for disabled people (optional)" name="accessibility" maxLength={500} rows={3} required={false} defaultValue={event?.accessibility ?? ""} />

      <h2 className="pt-4 text-2xl">Your questions (optional)</h2>
      <fieldset className="space-y-3">
        <legend className="sr-only">Your questions (optional)</legend>
        <p className="text-sm text-muted">
          Everyone who joins has to answer them, so ask only what you need, like a T-shirt size. Never ask for ID numbers, caste, religion, income or money.
        </p>
        {[0, 1, 2].map((i) => (
          <Field key={i} label={`Question ${i + 1}`} name={`question-${i}`} maxLength={150} required={false} defaultValue={event?.questions[i]} />
        ))}
      </fieldset>
      <h2 className="pt-4 text-2xl">Who is in charge on the day?</h2>
      <p className="text-muted">Not shown on the event page. Only volunteers with a confirmed place will see it.</p>
      <Field label="Coordinator’s name" name="coordinator_name" maxLength={80} defaultValue={event?.coordinator_name} />
      <Field label="Coordinator’s phone number" name="coordinator_phone" type="tel" maxLength={30} defaultValue={event?.coordinator_phone} />
    </Form>
  );
}

export function PublishForm({ id, online }: { id: string; online: boolean }) {
  return (
    <Form submit="Publish the event" onSubmit={then(`/ngo/events/${id}`, (data) => publishEvent(id, data))}>
      <Checkbox name="accept" required>
        Everything here is true{online ? "" : ", the event is not at a private home,"} and nobody has to pay to take part.
      </Checkbox>
    </Form>
  );
}

export function CancelForm({ id }: { id: string }) {
  return (
    <Form submit="Cancel the event" quiet onSubmit={then(`/ngo/events/${id}`, (data) => cancelEvent(id, data))}>
      <TextArea label="Why is it cancelled?" hint="Shown on the event page. While your NGO is new, only you and our admins see it." name="reason" maxLength={500} rows={3} />
    </Form>
  );
}

export function EndForm({ id }: { id: string }) {
  return (
    <Form submit="End the event now" quiet onSubmit={then(`/ngo/events/${id}/attendance?ended=1`, (data) => endEvent(id, data))}>
      <Checkbox name="accept" required>
        The event is over for everyone. We email all who had a place, also those still on their way.
      </Checkbox>
    </Form>
  );
}

export function DeleteDraft({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={textButton}>
        Delete this event
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-6">
      <span>Delete it for good?</span>
      <button
        type="button"
        className={textButton}
        onClick={async () => {
          const problem = await deleteDraft(id).catch(() => "We could not reach VolunteerHub. Try again.");
          if (problem) setError(problem);
          else leaveTo("/ngo/events");
        }}
      >
        Yes, delete
      </button>
      <button type="button" onClick={() => setAsking(false)} className={textButton}>
        Keep it
      </button>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
