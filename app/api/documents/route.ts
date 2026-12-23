import { consume } from "@/lib/auth";
import { documents } from "@/lib/ngo";
import { change, isOpen, myNgo } from "@/lib/ngo-server";
import { getSession } from "@/lib/session";
import { readBody, transfer } from "@/lib/transfer";

const MAX = 5 * 1024 * 1024;
const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  // Server actions check this by themselves; a plain route has to do it.
  if (request.headers.get("origin") !== new URL(process.env.SITE_URL!).origin) return refuse(403, "This request was not allowed.");
  const session = await getSession();
  if (!session) return refuse(401, "Log in again, then upload the file.");
  const { id } = session.user;
  const kind = new URL(request.url).searchParams.get("kind") ?? "";
  if (!Object.hasOwn(documents, kind)) return refuse(400, "This kind of document is not accepted.");
  if (Number(request.headers.get("content-length")) > MAX) return refuse(413, "This file is larger than 5 MB.");
  if (!(await consume(`upload:${id}`, { window: 3600, max: 40 })).allowed) {
    return refuse(429, "You have uploaded many files. Wait an hour, then try again.");
  }
  return transfer("upload", id, async () => {
    // Before the file is read, so an account without an application cannot make us hold one.
    const mine = await myNgo(id);
    if (!mine || !isOpen(mine.ngo.status)) return refuse(400, "This application cannot be changed right now. Reload the page to see where it is.");
    const file = await readBody(request, MAX);
    if (!file) return refuse(413, "This file is larger than 5 MB, or took too long to arrive.");
    const problem = await change(id, (client) => client.query("select public.save_document($1, $2)", [kind, file]));
    return problem ? refuse(400, problem) : Response.json({ ok: true });
  });
}
