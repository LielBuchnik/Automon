import { getDashboardSummary } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requirePageOrganization();
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const { db } = getDb();
  const data = await getDashboardSummary(db, actor);

  return (
    <AppShell session={session}>
      <DashboardClient initial={{ data, updatedAt: new Date().toISOString() }} />
    </AppShell>
  );
}
