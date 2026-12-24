import { Flag } from "lucide-react";
import Link from "next/link";

/* eslint-disable @next/next/no-img-element -- see components/picture.tsx */

export const PhotoView = ({ id }: { id: string }) => <img src={`/api/photos/${id}`} alt="The photo" className="max-h-128 w-full rounded-3xl bg-subtle object-contain" />;

type GridProps = { photos: { id: string }[]; /** The title of the event. */ of: string };
/** Each opens in full size, and anyone can ask for one to go. */
const FIRST = 6;
export function PhotoGrid({ photos, of }: GridProps) {
  return (
    <>
      <Grid photos={photos.slice(0, FIRST)} from={0} of={of} />
      {photos.length > FIRST && (
        <details className="mt-3">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium underline underline-offset-4">See the other {photos.length - FIRST}</summary>
          <div className="mt-3">
            <Grid photos={photos.slice(FIRST)} from={FIRST} of={of} />
          </div>
        </details>
      )}
    </>
  );
}

function Grid({ photos, from, of }: GridProps & { from: number }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map(({ id }, i) => (
        <li key={id} className="min-w-0">
          <a href={`/api/photos/${id}`} target="_blank" rel="noopener" className="block overflow-hidden rounded-2xl bg-subtle">
            <img src={`/api/photos/${id}?small`} alt={`Photo ${from + i + 1} of ${of}`} loading="lazy" decoding="async" className="aspect-4/3 w-full object-cover" />
          </a>
          <Link href={`/report?photo=${id}`} aria-label={`Ask to remove: photo ${from + i + 1}`} className="inline-flex min-h-11 items-center gap-1.5 leading-tight text-muted underline underline-offset-4">
            <Flag className="size-4" aria-hidden="true" /> Ask to remove
          </Link>
        </li>
      ))}
    </ul>
  );
}
