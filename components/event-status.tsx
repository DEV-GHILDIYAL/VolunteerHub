import { CircleAlert, CircleCheck, CircleX, Clock, EyeOff, Pencil } from "lucide-react";
import type { EventSummary } from "@/lib/event-server";

const looks = {
  draft: ["Not published", Pencil, "bg-subtle text-ink"],
  submitted: ["Being checked", Clock, "bg-warning-tint text-warning"],
  changing: ["A change to check", Clock, "bg-warning-tint text-warning"],
  published: ["Published", CircleCheck, "bg-success-tint text-success"],
  over: ["Over", CircleCheck, "bg-subtle text-ink"],
  late: ["Date has passed", CircleAlert, "bg-warning-tint text-warning"],
  cancelled: ["Cancelled", CircleX, "bg-error-tint text-error"],
  suspended: ["Hidden by an admin", EyeOff, "bg-error-tint text-error"],
} as const;

export function EventStatus({ event: { status, starts_at, ends_at, changing } }: { event: EventSummary }) {
  const now = new Date();
  const look = changing
    ? "changing"
    : status === "published" && ends_at <= now ? "over" : (status === "draft" || status === "submitted") && starts_at <= now ? "late" : status;
  const [label, Icon, colours] = looks[look];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-medium ${colours}`}>
      <Icon className="size-4" aria-hidden="true" /> {label}
    </span>
  );
}
