import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db().query("select 1");
    return Response.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
