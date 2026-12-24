import { CircleAlert, CircleCheck, Clock, Pencil } from "lucide-react";
import type { Status } from "@/lib/ngo";

const looks = {
  draft: ["Not sent", Pencil, "bg-subtle text-ink"],
  submitted: ["Being checked", Clock, "bg-warning-tint text-warning"],
  changes_requested: ["Changes needed", CircleAlert, "bg-warning-tint text-warning"],
  verified: ["Verified", CircleCheck, "bg-success-tint text-success"],
  rejected: ["Not approved", CircleAlert, "bg-error-tint text-error"],
  suspended: ["Suspended", CircleAlert, "bg-error-tint text-error"],
  expired: ["Approval expired", CircleAlert, "bg-warning-tint text-warning"],
} as const;

export function NgoStatus({ status, canPublish }: { status: Status; canPublish: boolean }) {
  const [label, Icon, colours] = looks[status === "verified" && !canPublish ? "expired" : status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-medium ${colours}`}>
      <Icon className="size-4" aria-hidden="true" /> {label}
    </span>
  );
}
