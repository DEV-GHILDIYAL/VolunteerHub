import { isId } from "@/lib/event-server";
import { openPhoto } from "@/lib/photos-server";
import { getSession } from "@/lib/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) return new Response("Not found", { status: 404 });
  const small = new URL(request.url).searchParams.has("small");
  let photo = await openPhoto("", id, small);
  const everyone = Boolean(photo);
  if (!photo) {
    const session = await getSession();
    if (session) photo = await openPhoto(session.user.id, id, small);
  }
  if (!photo) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(photo.data, {
    headers: {
      "Content-Type": "image/jpeg",
      // Short, because people can ask for a photo to go at once.
      "Cache-Control": everyone ? "public, max-age=300" : "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "Content-Disposition": "inline",
    },
  });
}
