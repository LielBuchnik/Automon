import Link from "next/link";
import { listMissingAutomations } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

function asRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export default async function MissingPage() {
  const session = await requirePageOrganization();
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const { db } = getDb();
  const rows = asRows(await listMissingAutomations(db, actor));

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Missing reports</h1>
          <p className="mt-1 text-ink-500">
            Automations past their missing deadline with active monitoring.
          </p>
        </div>

        {rows.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-ink-500">
              No missing automations right now.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => {
              const slug = String(row.automation_slug);
              const missingAt = row.missing_at ? new Date(String(row.missing_at)) : null;
              const overdueMs = missingAt ? Date.now() - missingAt.getTime() : 0;
              const overdueMinutes = Math.max(0, Math.round(overdueMs / 60_000));
              return (
                <Card key={String(row.automation_environment_id)}>
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                      <CardTitle>
                        <Link href={`/automations/${slug}`} className="hover:underline">
                          {String(row.automation_name)}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        {String(row.environment_name)} · Owner {String(row.owner_name)}
                      </CardDescription>
                    </div>
                    <HealthBadge health="missing" />
                  </CardHeader>
                  <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs uppercase text-ink-500">Last report</p>
                      <p className="font-medium">
                        {row.last_report_at ? String(row.last_report_at) : "Never"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Next expected</p>
                      <p className="font-medium">
                        {row.next_expected_at ? String(row.next_expected_at) : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Missing deadline</p>
                      <p className="font-medium">{row.missing_at ? String(row.missing_at) : "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Overdue</p>
                      <p className="font-medium">{overdueMinutes} min</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Incident</p>
                      <p className="font-medium">
                        {row.incident_status ? String(row.incident_status) : "none"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
