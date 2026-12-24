import { consume } from "@/lib/auth";
import { isId } from "@/lib/event-server";
import { loggedOut } from "@/lib/logged-out";
import { makePicture } from "@/lib/make-picture";
import { change } from "@/lib/ngo-server";
import { getSession, runsNgo } from "@/lib/session";
import { readBody, transfer } from "@/lib/transfer";

const MAX = 5 * 1024 * 1024;
const refuse = (status: number, error: string) => Response.json({ error }, { status });

/** One photo of an event that took place. See app/api/pictures/route.ts for the order of the checks. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(process.env.SITE_URL!).origin) return refuse(403, "This request was not allowed.");
  const session = await getSession();
  if (!session) return refuse(401, loggedOut);
  const { id } = session.user;
  const event = new URL(request.url).searchParams.get("event") ?? "";
  if (!isId(event)) return refuse(400, "Reload the page and try again.");
  if (Number(request.headers.get("content-length")) > MAX) return refuse(413, "This photo is larger than 5 MB.");
  if (!(await consume(`photo:${id}`, { window: 24 * 3600, max: 100 })).allowed) return refuse(429, "You have added 100 photos today. Add the rest tomorrow.");
  return transfer("upload", id, async () => {
    if ((await runsNgo(id))?.status !== "verified") return refuse(400, "Only an NGO that we have checked can add photos.");
    const file = await readBody(request, MAX);
    if (!file) return refuse(413, "This photo is larger than 5 MB, or took too long to arrive.");
    let made: Awaited<ReturnType<typeof makePicture>>;
    try {
      made = await makePicture("event", file);
    } catch (error) {
      return refuse(400, (error as Error).message);
    }
    const problem = await change(id, (client) => client.query("select public.save_photo($1, $2, $3)", [event, made.data, made.small]));
    return problem ? refuse(400, problem) : Response.json({ ok: true });
  });
}
