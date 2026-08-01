import { notFound } from "next/navigation";
import { canEditContent } from "@automon/auth";
import { DomainError, getIncidentDetails } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { SafeJson } from "@/components/safe-json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { AcknowledgeButton } from "../acknowledge-button";

export const dynamic = "force-dynamic";

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageOrganization();
  const { id } = await params;
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };

  let incident;
  try {
    const { db } = getDb();
    incident = await getIncidentDetails(db, actor, id);
  } catch (error) {
    if (error instanceof DomainError && error.status === 404) notFound();
    throw error;
  }

  const canAck = canEditContent(session.organization!.role);

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="space-y-2">
          <Button variant="ghost" href="/incidents" className="h-auto px-0 text-ink-500">
            ← Back to incidents
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-ink-950">{incident.title}</h1>
            <Badge variant="secondary">{incident.incidentType}</Badge>
            <Badge variant="muted">{incident.status}</Badge>
          </div>
          <p className="text-sm text-ink-500">
            {incident.automationEnvironment.automation.name} ·{" "}
            {incident.automationEnvironment.environment.name}
          </p>
        </div>

        {canAck && incident.status === "open" ? (
          <AcknowledgeButton incidentId={incident.id} />
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Timeline</CardTitle>
            <CardDescription>Incident and reporting events.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {incident.events.map((event) => (
              <div key={event.id} className="border-b border-[var(--border)] pb-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium" data-testid="incident-event-type">
                    {event.eventType}
                  </p>
                  <p className="text-xs text-ink-500">{event.createdAt.toISOString()}</p>
                </div>
                <SafeJson value={event.payload} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
