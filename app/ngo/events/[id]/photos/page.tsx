import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { myEvent } from "@/lib/event-server";
import { photosOf } from "@/lib/photos-server";
import { requireUser } from "@/lib/session";
import { Album } from "./album";

export const metadata: Metadata = { title: "Photos" };

export default async function PhotosPage({ params }: PageProps<"/ngo/events/[id]/photos">) {
  const user = await requireUser();
  const event = await myEvent(user.id, (await params).id);
  const now = new Date();
  if (event?.status !== "published" || event.starts_at > now) notFound();
  const photos = await photosOf(user.id, event.id);
  const open = event.ends_at.getTime() > now.getTime() - 60 * 24 * 3600_000;
  return (
    <PageHead back={[`/ngo/events/${event.id}`, event.title]} title="Photos">
      <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-lg">
        <li>At first only you, our admins and the people who came can see them. Private ones are deleted half a year after the event.</li>
        <li>You can ask us to make 5 public. We check each one first.</li>
        <li>Leave out everyone who did not want to be in a photo. Never make the face of a child public.</li>
      </ul>
      <div className="mt-8">
        {!open && <p className="mb-6 font-medium">The time to add photos is over. It ends 60 days after the event.</p>}
        <Album event={event.id} photos={photos} open={open} />
      </div>
    </PageHead>
  );
}
