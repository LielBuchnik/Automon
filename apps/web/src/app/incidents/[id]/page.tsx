import { notFound } from "next/navigation";
import { canEditContent } from "@automon/auth";
import { DomainError, formatDurationSeconds, getIncidentDetails } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { OpsRefresh } from "@/components/ops-refresh";
import { RelativeTime } from "@/components/relative-time";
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
  const end = incident.resolvedAt?.getTime() ?? Date.now();
  const durationSec = Math.max(0, Math.floor((end - incident.openedAt.getTime()) / 1000));
  const slug = incident.automationEnvironment.automation.slug;

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Button variant="ghost" href="/incidents" className="h-auto px-0 text-ink-500">
              ← Back to incidents
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight text-ink-950">
                {incident.title}
              </h1>
              <Badge variant="secondary">{incident.incidentType}</Badge>
              <Badge variant="muted">{incident.status}</Badge>
              <Badge variant="muted">{incident.severity}</Badge>
            </div>
            <p className="text-sm text-ink-500">
              {incident.automationEnvironment.automation.name} ·{" "}
              {incident.automationEnvironment.environment.name}
            </p>
          </div>
          <OpsRefresh />
        </div>

        {canAck && incident.status === "open" ? (
          <AcknowledgeButton incidentId={incident.id} />
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
            <CardDescription>Incident metadata and related runs.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Opened</p>
              <p className="mt-1 font-medium">
                <RelativeTime value={incident.openedAt} />
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Duration</p>
              <p className="mt-1 font-medium">{formatDurationSeconds(durationSec)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Acknowledged
              </p>
              <p className="mt-1 font-medium">
                {incident.acknowledgedAt ? <RelativeTime value={incident.acknowledgedAt} /> : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Resolved</p>
              <p className="mt-1 font-medium">
                {incident.resolvedAt ? <RelativeTime value={incident.resolvedAt} /> : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Opening run
              </p>
              <p className="mt-1 font-medium">
                {incident.openingRunId ? (
                  <Button
                    href={`/automations/${slug}/runs/${incident.openingRunId}`}
                    variant="outline"
                  >
                    View opening run
                  </Button>
                ) : (
                  "—"
                )}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Resolution run
              </p>
              <p className="mt-1 font-medium">
                {incident.resolutionRunId ? (
                  <Button
                    href={`/automations/${slug}/runs/${incident.resolutionRunId}`}
                    variant="outline"
                  >
                    View resolution run
                  </Button>
                ) : (
                  "—"
                )}
              </p>
            </div>
            <div className="sm:col-span-2">
              <Button href={`/automations/${slug}`} variant="outline">
                Open automation
              </Button>
            </div>
          </CardContent>
        </Card>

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
                  <p className="text-xs text-ink-500">
                    <RelativeTime value={event.createdAt} />
                  </p>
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
