import { consume } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { transfer } from "@/lib/transfer";

const extensions: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
const missing = () => new Response("Not found", { status: 404 });

// The database decides who may open the file, and records that they did.
export async function GET(_request: Request, { params }: RouteContext<"/api/documents/[id]">) {
  const { id } = await params;
  const session = await getSession();
  if (!session || !/^[0-9a-f-]{36}$/.test(id)) return missing();
  const user = session.user.id;
  // shortcut: a slow download keeps its file in memory after transfer() ends, so the count stays low; stream from S3 when files move there
  const max = (await isAdmin(user)) ? 200 : 20;
  if (!(await consume(`open:${user}`, { window: 3600, max })).allowed) {
    return new Response("You have opened many files. Wait an hour, then try again.", { status: 429 });
  }
  return transfer("download", user, async () => {
    const file = await asUser(user, async (client) => {
      const { rows } = await client.query<{ kind: string; mime: string; data: Buffer<ArrayBuffer> }>("select * from public.open_document($1)", [id]);
      return rows[0];
    }).catch((error: { code?: string }) => {
      console.error("A document was not opened:", error.code ?? "unknown error");
    });
    if (!file) return missing();
    return new Response(file.data, {
      headers: {
        "Content-Type": file.mime,
        // Always a download: a file from a stranger never opens inside our site.
        "Content-Disposition": `attachment; filename="${file.kind}.${extensions[file.mime]}"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
