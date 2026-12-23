import { CircleCheck, CircleX, Clock, EyeOff, ListOrdered } from "lucide-react";
import { listCloses } from "@/lib/hours";
import type { MyEvent } from "@/lib/volunteer-server";

const looks = {
  confirmed: ["Your place is confirmed", CircleCheck, "bg-success-tint text-success"],
  pending: ["Waiting for the NGO", Clock, "bg-warning-tint text-warning"],
  waitlisted: ["On the waiting list", ListOrdered, "bg-warning-tint text-warning"],
  rejected: ["No place this time", CircleX, "bg-subtle text-ink"],
  attended: ["You were there", CircleCheck, "bg-success-tint text-success"],
  no_show: ["Marked as absent", CircleX, "bg-subtle text-ink"],
  unrecorded: ["Hours not recorded yet", Clock, "bg-warning-tint text-warning"],
  missed: ["The NGO recorded no hours", CircleX, "bg-subtle text-ink"],
  withdrawn: ["You left", CircleX, "bg-subtle text-ink"],
  event_cancelled: ["Cancelled", CircleX, "bg-error-tint text-error"],
  hidden: ["On hold, do not go yet", EyeOff, "bg-error-tint text-error"],
} as const;

export function Standing({ event: { status, state, line, starts_at, ends_at, change_waiting } }: { event: MyEvent }) {
  const active = status === "confirmed" || status === "pending" || status === "waitlisted";
  const now = new Date();
  const look =
    active && state === "hidden" && ends_at > now
      ? "hidden"
      : status === "confirmed" && ends_at <= now
        ? listCloses({ ends_at }) > now
          ? "unrecorded"
          : "missed"
        : (status === "pending" || status === "waitlisted") && starts_at <= now
          ? "rejected"
          : status;
  const [label, Icon, colours] = looks[look];
  return (
    <>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${colours}`}>
        <Icon className="size-4 shrink-0" aria-hidden="true" /> {label}
        {look === "waitlisted" && state === "on" && line && `, number ${line}`}
      </span>
      {change_waiting && <p className="mt-2 font-medium text-warning">The NGO wants to change the time or place, and we are checking it. Call the coordinator before you go.</p>}
    </>
  );
}
