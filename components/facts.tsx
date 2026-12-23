import type { ReactNode } from "react";

export function Facts({ rows, stacked }: { rows: [string, ReactNode][]; stacked?: boolean }) {
  return (
    <dl className="mt-3 divide-y divide-line border-y border-line">
      {rows.map(([label, value]) => (
        <div key={label} className={`gap-6 py-2.5 ${stacked ? "" : "sm:grid sm:grid-cols-[12rem_1fr]"}`}>
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 font-medium break-words whitespace-pre-line">{value || "Not given"}</dd>
        </div>
      ))}
    </dl>
  );
}
