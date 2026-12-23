import Link from "next/link";
import type { NgoSummary } from "@/lib/public-server";
import { NgoLogo } from "./picture";

export function NgoCards({ ngos }: { ngos: NgoSummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {ngos.map((ngo) => (
        <li key={ngo.id} className="group relative flex min-w-0 gap-4 rounded-3xl bg-surface p-5">
          <NgoLogo id={ngo.logo} name={ngo.legal_name} size="md" />
          <div className="min-w-0">
            {/* The link covers the whole card. */}
            <Link href={`/ngos/${ngo.id}`} className="text-lg leading-tight font-bold tracking-tight break-words underline-offset-4 after:absolute after:inset-0 after:rounded-3xl group-hover:underline">
              {ngo.legal_name}
            </Link>
            <p className="mt-1 break-words text-muted">
              {ngo.state}. {ngo.causes.slice(0, 2).join(", ")}.
            </p>
            <p className="mt-1 font-semibold">{ngo.coming ? `${ngo.coming} coming ${ngo.coming === 1 ? "event" : "events"}` : "No coming events"}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
