import type { Metadata } from "next";
import { PageHead } from "@/components/page-head";
import { asUser } from "@/lib/db";
import { formatMoment } from "@/lib/event";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "What happened lately" };

type Entry = { at: Date; actor: string | null; action: string; ngo: string | null; event: string | null; detail: string | null };

export default async function LogPage() {
  const admin = await requireAdmin();
  const entries = await asUser(admin.id, async (client) => (await client.query<Entry>("select * from public.recent_log()")).rows);
  return (
    <PageHead back={["/admin", "Admin"]} title="What happened lately" intro="The last 200 changes by NGOs and admins. Nobody can edit this list.">
      <ol className="divide-y divide-line rounded-3xl bg-surface px-5">
        {entries.map((entry, i) => (
          <li key={i} className="py-3">
            <p className="font-semibold break-words">
              {entry.action} {entry.detail && <span className="font-normal">{entry.detail}</span>}
            </p>
            <p className="break-words text-muted">
              {[formatMoment(entry.at), entry.actor ?? "Deleted account", entry.ngo, entry.event].filter(Boolean).join(". ")}
            </p>
          </li>
        ))}
      </ol>
    </PageHead>
  );
}
