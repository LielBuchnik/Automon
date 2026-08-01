import { NextResponse } from "next/server";
import { listAutomationsQuerySchema } from "@automon/contracts";
import { listAutomations } from "@automon/domain";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export async function GET(request: Request) {
  const session = await requirePageOrganization();
  const url = new URL(request.url);
  const parsed = listAutomationsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid query" },
      { status: 400 },
    );
  }
  const { db } = getDb();
  const data = await listAutomations(
    db,
    {
      userId: session.user.id,
      organizationId: session.organization!.id,
      role: session.organization!.role,
    },
    parsed.data,
  );
  return NextResponse.json({ data, updatedAt: new Date().toISOString() });
}
