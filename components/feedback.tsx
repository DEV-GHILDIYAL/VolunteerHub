import { ratings } from "@/lib/hours";
import type { Given } from "@/lib/hours-server";

/** What volunteers wrote, without names. */
export function Feedback({ given }: { given: Given[] }) {
  if (!given.length) return null;
  return (
    <section>
      <h2 className="text-2xl">What volunteers said: {given.length}</h2>
      <ul className="mt-3 space-y-3">
        {given.map(({ rating, comment }, i) => (
          <li key={i} className="rounded-3xl bg-surface p-5">
            <p className="font-semibold">{ratings[rating as keyof typeof ratings]}</p>
            {comment && <p className="mt-1 max-w-prose break-words whitespace-pre-line">{comment}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
