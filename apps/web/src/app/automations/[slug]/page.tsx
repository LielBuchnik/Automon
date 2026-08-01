import { notFound } from "next/navigation";
import { canEditAutomation, canManageApiKeys } from "@automon/auth";
import {
  DomainError,
  findActiveIncident,
  getAutomationBySlug,
  listApiKeysForAutomation,
} from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { formatCategory, formatInterval, formatSchedule } from "@/lib/format";
import { requirePageOrganization } from "@/lib/session";
import { ApiKeySection } from "./api-key-section";
import { EnableToggle } from "./enable-toggle";

export const dynamic = "force-dynamic";

export default async function AutomationDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const session = await requirePageOrganization();
  const { slug } = await params;

  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };

  let automation;
  try {
    const { db } = getDb();
    automation = await getAutomationBySlug(db, actor, slug);
  } catch (error) {
    if (error instanceof DomainError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const canEdit = canEditAutomation(
    session.organization!.role,
    automation.primaryOwner.id,
    session.user.id,
  );
  const canManageKeys = canManageApiKeys(session.organization!.role);
  const { db } = getDb();
  let existingKeys: Awaited<ReturnType<typeof listApiKeysForAutomation>> = [];
  if (canManageKeys) {
    existingKeys = await listApiKeysForAutomation(db, actor, slug);
  }
  const activeMissing = await findActiveIncident(
    db,
    actor.organizationId,
    automation.automationEnvironmentId,
    "missing",
  );

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Button variant="ghost" href="/automations" className="h-auto px-0 text-ink-500">
              ← Back to automations
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight text-ink-950">
                {automation.name}
              </h1>
              {!automation.enabled ? <Badge variant="muted">Disabled</Badge> : null}
            </div>
            <p className="text-sm text-ink-500">
              {formatCategory(automation.category)} · {automation.environment.name} ·{" "}
              {automation.primaryOwner.name}
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <HealthBadge health={automation.currentHealth} />
            <EnableToggle slug={automation.slug} enabled={automation.enabled} canEdit={canEdit} />
          </div>
        </div>

        {automation.waitingForFirstReport ? (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center">
              <p className="text-lg font-medium text-ink-900">Waiting for first report</p>
              <p className="mt-2 text-sm text-ink-500">
                Health: Unknown · Latest report: {automation.latestReportLabel}
              </p>
              <p className="mt-1 text-sm text-ink-500">{automation.nextExpectedLabel}</p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Latest report</CardTitle>
              <CardDescription>Effective report controlling current health.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Status
                </dt>
                <dd className="mt-1 font-medium" data-testid="latest-report-status">
                  {automation.latestReportStatus ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Received at
                </dt>
                <dd className="mt-1 font-medium">{automation.latestReportAt ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Next expected
                </dt>
                <dd className="mt-1 font-medium" data-testid="next-expected">
                  {automation.nextExpectedAt ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Missing deadline
                </dt>
                <dd className="mt-1 font-medium" data-testid="missing-at">
                  {automation.missingAt ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  First report
                </dt>
                <dd className="mt-1 font-medium">{automation.firstReportAt ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Message
                </dt>
                <dd className="mt-1 font-medium">{automation.latestReportMessage ?? "—"}</dd>
              </div>
              {activeMissing ? (
                <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="font-medium text-red-800" data-testid="active-missing-incident">
                    Active missing incident · {activeMissing.status}
                  </p>
                  <p className="mt-1 text-sm text-red-700">
                    Opened {activeMissing.openedAt.toISOString()}
                  </p>
                  <Button
                    className="mt-3"
                    href={`/incidents/${activeMissing.id}`}
                    variant="outline"
                  >
                    View incident
                  </Button>
                </div>
              ) : null}
              {automation.lastEffectiveRunId ? (
                <div className="sm:col-span-2">
                  <Button
                    href={`/automations/${automation.slug}/runs/${automation.lastEffectiveRunId}`}
                  >
                    View latest run
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Overview</CardTitle>
              <CardDescription>Core automation metadata.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Slug
                  </dt>
                  <dd className="mt-1 font-medium">{automation.slug}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Description
                  </dt>
                  <dd className="mt-1 text-ink-700">
                    {automation.description || "No description provided."}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Owner
                  </dt>
                  <dd className="mt-1 font-medium">
                    {automation.primaryOwner.name} ({automation.primaryOwner.email})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Team
                  </dt>
                  <dd className="mt-1 font-medium">{automation.team?.name ?? "None"}</dd>
                </div>
                {automation.tags.length > 0 ? (
                  <div>
                    <dt className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      Tags
                    </dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {automation.tags.map((tag) => (
                        <Badge key={tag.id} variant="secondary">
                          {tag.name}
                        </Badge>
                      ))}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Schedule & monitoring</CardTitle>
              <CardDescription>Expected reporting cadence and monitoring settings.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Environment
                  </dt>
                  <dd className="mt-1 font-medium">
                    {automation.environment.name}
                    {automation.environment.isProduction ? " (production)" : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Schedule
                  </dt>
                  <dd className="mt-1 font-medium">
                    {formatSchedule(automation.intervalSeconds, automation.gracePeriodSeconds)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Interval
                  </dt>
                  <dd className="mt-1 font-medium">{formatInterval(automation.intervalSeconds)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Grace period
                  </dt>
                  <dd className="mt-1 font-medium">
                    {formatInterval(automation.gracePeriodSeconds)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Timezone
                  </dt>
                  <dd className="mt-1 font-medium">{automation.timezone}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Monitoring
                  </dt>
                  <dd className="mt-1 font-medium">
                    {automation.monitoringEnabled ? "Enabled" : "Disabled"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>

        {canManageKeys ? (
          <ApiKeySection
            automationSlug={automation.slug}
            environmentId={automation.environment.id}
            environmentName={automation.environment.name}
            apiUrl={getServerEnv().API_URL}
            existingKeys={existingKeys}
          />
        ) : null}
      </div>
    </AppShell>
  );
}
