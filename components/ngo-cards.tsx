import Link from "next/link";
import type { NgoSummary } from "@/lib/public-server";
import { pictureUrl } from "@/lib/pictures";
import { NgoLogo } from "./picture";

export function NgoCards({ ngos }: { ngos: NgoSummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {ngos.map((ngo) => (
        <li key={ngo.id} className="group relative min-w-0 overflow-hidden rounded-3xl bg-surface">
          <div className="ngo-glow relative aspect-3/1 overflow-hidden">
            {ngo.cover && (
              // eslint-disable-next-line @next/next/no-img-element -- see components/picture.tsx
              <img src={pictureUrl(ngo.cover, true)} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
            )}
          </div>
          <div className="relative -mt-7 px-5 pb-5">
            <NgoLogo id={ngo.logo} name={ngo.legal_name} size="md" />
            {/* The link covers the whole card. */}
            <Link href={`/ngos/${ngo.id}`} className="mt-3 block text-lg leading-tight font-bold tracking-tight break-words underline-offset-4 after:absolute after:inset-0 after:rounded-3xl group-hover:underline">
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
