import { CircleCheck, Clock } from "lucide-react";

const rows = [
  { name: "Asha", time: "9:02 to 11:08", hours: "2 h", confirmed: true },
  { name: "Kabir", time: "9:00 to 11:20", hours: "2 h 15 min", confirmed: true },
  { name: "Meera", time: "9:10 to 11:15", hours: "2 h", confirmed: true },
  { name: "Rohan", time: "9:05 to 11:10", hours: "2 h", confirmed: false },
];

export function AttendanceSample() {
  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-surface">
      <figcaption className="border-b border-line px-5 py-4">
        <span className="block text-sm font-medium text-muted">Sample attendance sheet</span>
        <span className="block text-xl font-bold">Park clean-up</span>
      </figcaption>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-3">
            <span className="font-bold">{row.name}</span>
            <span className="text-right font-bold tabular-nums">{row.hours}</span>
            <span className="text-muted tabular-nums">{row.time}</span>
            {row.confirmed ? (
              <span className="inline-flex items-center gap-1.5 rounded-sm bg-success-tint px-2 py-0.5 text-sm font-medium text-success">
                <CircleCheck className="size-4" aria-hidden="true" />
                NGO confirmed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-sm bg-warning-tint px-2 py-0.5 text-sm font-medium text-warning">
                <Clock className="size-4" aria-hidden="true" />
                Waiting for NGO
              </span>
            )}
          </li>
        ))}
      </ul>
    </figure>
  );
}
