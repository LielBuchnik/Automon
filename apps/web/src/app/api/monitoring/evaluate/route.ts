import { NextResponse } from "next/server";
import { evaluateMonitoringBatch } from "@automon/domain";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

/** Admin-only helper for Phase 4 verification (controllable clock). */
export async function POST(request: Request) {
  const session = await requirePageOrganization();
  if (session.organization?.role !== "admin") {
    return NextResponse.json({ error: "Admin role required" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    now?: string;
    batchSize?: number;
  };
  const { db } = getDb();
  const stats = await evaluateMonitoringBatch(db, {
    now: body.now ? new Date(body.now) : new Date(),
    batchSize: body.batchSize,
  });
  return NextResponse.json({ data: stats });
}
