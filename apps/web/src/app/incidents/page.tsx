import Link from "next/link";
import { canEditContent } from "@automon/auth";
import { listActiveIncidents } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { AcknowledgeButton } from "./acknowledge-button";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  const session = await requirePageOrganization();
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const { db } = getDb();
  const incidents = await listActiveIncidents(db, actor);
  const canAck = canEditContent(session.organization!.role);

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Incidents</h1>
          <p className="mt-1 text-ink-500">Active incidents for this organization.</p>
        </div>

        {incidents.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-ink-500">
              No active incidents.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {incidents.map((incident) => (
              <Card key={incident.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div>
                    <CardTitle>
                      <Link href={`/incidents/${incident.id}`} className="hover:underline">
                        {incident.title}
                      </Link>
                    </CardTitle>
                    <CardDescription>
                      {incident.automationEnvironment.automation.name} ·{" "}
                      {incident.automationEnvironment.environment.name}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Badge variant="secondary">{incident.incidentType}</Badge>
                    <Badge variant="muted">{incident.status}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm">
                  <p className="text-ink-500">
                    Opened {incident.openedAt.toISOString()}
                    {incident.summary ? ` · ${incident.summary}` : ""}
                  </p>
                  {canAck && incident.status === "open" ? (
                    <AcknowledgeButton incidentId={incident.id} />
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
