import { NextResponse } from "next/server";
import { getDashboardSummary } from "@automon/domain";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export async function GET() {
  const session = await requirePageOrganization();
  const { db } = getDb();
  const data = await getDashboardSummary(db, {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  });
  return NextResponse.json({ data, updatedAt: new Date().toISOString() });
}
