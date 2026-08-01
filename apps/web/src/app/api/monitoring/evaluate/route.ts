import { NextResponse } from "next/server";
import { evaluateMonitoringBatch } from "@automon/domain";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { requirePageOrganization } from "@/lib/session";

/** Development/test-only evaluator helper. Disabled unless ENABLE_TEST_CLOCK_ENDPOINTS=true. */
export async function POST(request: Request) {
  const env = getServerEnv();
  if (env.NODE_ENV === "production" || !env.ENABLE_TEST_CLOCK_ENDPOINTS) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await requirePageOrganization();
  if (session.organization?.role !== "admin") {
    return NextResponse.json({ error: "Admin role required" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    now?: string;
    batchSize?: number;
    automationEnvironmentId?: string;
  };
  const { db } = getDb();
  const stats = await evaluateMonitoringBatch(db, {
    now: body.now ? new Date(body.now) : new Date(),
    batchSize: body.batchSize,
  });
  return NextResponse.json({
    data: {
      ...stats,
      testOnly: true,
      automationEnvironmentId: body.automationEnvironmentId ?? null,
    },
  });
}
