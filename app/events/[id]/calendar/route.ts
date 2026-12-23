import { calendarFile } from "@/lib/calendar";
import { isId, publicEvent } from "@/lib/event-server";

/** One event for the calendar of a phone. Only what every visitor can read. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = isId(id) ? await publicEvent(id) : undefined;
  if (event?.status !== "published") return new Response("Not found", { status: 404 });
  return new Response(calendarFile(event, `${process.env.SITE_URL}/events/${event.id}`), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="volunteerhub-event.ics"', "Cache-Control": "no-store" },
  });
}
