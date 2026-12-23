import { CircleCheck, CircleX, Clock, EyeOff, ListOrdered } from "lucide-react";
import type { MyEvent } from "@/lib/volunteer-server";

const looks = {
  confirmed: ["Your place is confirmed", CircleCheck, "bg-success-tint text-success"],
  pending: ["Waiting for the NGO", Clock, "bg-warning-tint text-warning"],
  waitlisted: ["On the waiting list", ListOrdered, "bg-warning-tint text-warning"],
  rejected: ["No place this time", CircleX, "bg-subtle text-ink"],
  withdrawn: ["You left", CircleX, "bg-subtle text-ink"],
  event_cancelled: ["Cancelled", CircleX, "bg-error-tint text-error"],
  hidden: ["On hold, do not go yet", EyeOff, "bg-error-tint text-error"],
} as const;

export function Standing({ event: { status, state, line, ends_at } }: { event: MyEvent }) {
  const active = status === "confirmed" || status === "pending" || status === "waitlisted";
  const [label, Icon, colours] = looks[active && state === "hidden" && ends_at > new Date() ? "hidden" : status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${colours}`}>
      <Icon className="size-4 shrink-0" aria-hidden="true" /> {label}
      {status === "waitlisted" && state === "on" && line && `, number ${line}`}
    </span>
  );
}
