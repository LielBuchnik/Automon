import { NextResponse } from "next/server";
import { deliverNotificationFromOutbox, dispatchOutboxBatch } from "@automon/domain";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { requirePageOrganization } from "@/lib/session";

/** Development/test-only outbox helper. Disabled unless ENABLE_TEST_CLOCK_ENDPOINTS=true. */
export async function POST() {
  const env = getServerEnv();
  if (env.NODE_ENV === "production" || !env.ENABLE_TEST_CLOCK_ENDPOINTS) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await requirePageOrganization();
  if (session.organization?.role !== "admin") {
    return NextResponse.json({ error: "Admin role required" }, { status: 403 });
  }

  const { db } = getDb();
  const forceFail = env.NOTIFICATION_FORCE_FAIL;
  const stats = await dispatchOutboxBatch(db, async (event) => {
    await deliverNotificationFromOutbox(db, {
      outboxEventId: event.eventId,
      forceFail,
      encryptionKey: env.NOTIFICATION_ENCRYPTION_KEY,
      nodeEnv: env.NODE_ENV,
      allowPrivate: env.ALLOW_PRIVATE_WEBHOOK_URLS,
      defaultTimeoutMs: env.WEBHOOK_DEFAULT_TIMEOUT_MS,
    });
  });
  return NextResponse.json({ data: { ...stats, testOnly: true } });
}
