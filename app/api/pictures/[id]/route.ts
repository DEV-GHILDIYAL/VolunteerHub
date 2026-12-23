import { isId } from "@/lib/event-server";
import { openPicture } from "@/lib/pictures-server";
import { getSession } from "@/lib/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) return new Response("Not found", { status: 404 });
  const small = new URL(request.url).searchParams.has("small");
  // As a visitor first, which needs no login and may be kept by a browser. An id always means the same picture,
  // but only for an hour, because an admin may take it down.
  let picture = await openPicture("", id, small);
  const everyone = Boolean(picture);
  if (!picture) {
    const session = await getSession();
    if (session) picture = await openPicture(session.user.id, id, small);
  }
  if (!picture) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(picture.data, {
    headers: {
      "Content-Type": picture.mime,
      "Cache-Control": everyone ? "public, max-age=3600" : "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "Content-Disposition": "inline",
    },
  });
}
