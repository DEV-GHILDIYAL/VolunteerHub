import { consume } from "@/lib/auth";
import { isId } from "@/lib/event-server";
import { loggedOut } from "@/lib/logged-out";
import { makePicture } from "@/lib/make-picture";
import { change } from "@/lib/ngo-server";
import { pictureKinds, type PictureKind } from "@/lib/pictures";
import { getSession, runsNgo } from "@/lib/session";
import { tellAdmins } from "@/lib/tell-admins";
import { readBody, transfer } from "@/lib/transfer";

const MAX = 5 * 1024 * 1024;
const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  // Server actions check this by themselves; a plain route has to do it.
  if (request.headers.get("origin") !== new URL(process.env.SITE_URL!).origin) return refuse(403, "This request was not allowed.");
  const session = await getSession();
  if (!session) return refuse(401, loggedOut);
  const { id } = session.user;
  const query = new URL(request.url).searchParams;
  const kind = query.get("kind") ?? "";
  const event = query.get("event");
  if (!Object.hasOwn(pictureKinds, kind) || (kind === "event") !== Boolean(event) || (event && !isId(event))) return refuse(400, "Reload the page and try again.");
  if (Number(request.headers.get("content-length")) > MAX) return refuse(413, "This picture is larger than 5 MB.");
  if (!(await consume(`picture:${id}`, { window: 3600, max: 30 })).allowed) return refuse(429, "You have uploaded many pictures. Wait an hour, then try again.");
  return transfer("upload", id, async () => {
    // Before the file is read, so an account without an NGO cannot make us work on one.
    if ((await runsNgo(id))?.status !== "verified") return refuse(400, "Only an NGO that we have checked can add pictures.");
    const file = await readBody(request, MAX);
    if (!file) return refuse(413, "This picture is larger than 5 MB, or took too long to arrive.");
    let admins: string[] | null = null;
    // Made before the database is asked, so no connection waits for it.
    let made: Awaited<ReturnType<typeof makePicture>>;
    try {
      made = await makePicture(kind as PictureKind, file);
    } catch (error) {
      return refuse(400, (error as Error).message);
    }
    const problem = await change(id, async (client) => {
      admins = (await client.query("select public.save_picture($1, $2, $3, $4) as ids", [kind, event, made.data, made.small])).rows[0].ids;
    });
    if (problem) return refuse(400, problem);
    if (admins) void tellAdmins(admins, "picture").catch(() => console.error("Admins were not told about a picture"));
    return Response.json({ ok: true });
  });
}
