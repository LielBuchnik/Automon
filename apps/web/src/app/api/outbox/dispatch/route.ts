import { NextResponse } from "next/server";
import { deliverNotificationFromOutbox, dispatchOutboxBatch } from "@automon/domain";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { requirePageOrganization } from "@/lib/session";

/** Admin-only helper: publish unpublished outbox rows via in-process test transport. */
export async function POST() {
  const session = await requirePageOrganization();
  if (session.organization?.role !== "admin") {
    return NextResponse.json({ error: "Admin role required" }, { status: 403 });
  }

  const { db } = getDb();
  const forceFail = getServerEnv().NOTIFICATION_FORCE_FAIL;
  const stats = await dispatchOutboxBatch(db, async (event) => {
    await deliverNotificationFromOutbox(db, {
      outboxEventId: event.eventId,
      forceFail,
    });
  });
  return NextResponse.json({ data: stats });
}
