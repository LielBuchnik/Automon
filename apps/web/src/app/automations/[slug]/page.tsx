import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { canEditAutomation, canManageApiKeys } from "@automon/auth";
import { listRunsQuerySchema } from "@automon/contracts";
import {
  DomainError,
  findActiveIncident,
  formatDurationSeconds,
  getAutomationBySlug,
  getMetricNames,
  getMetricSeries,
  listApiKeysForAutomation,
  listIncidents,
  listRunsForAutomation,
} from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { OpsRefresh } from "@/components/ops-refresh";
import { RelativeTime } from "@/components/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { formatCategory, formatInterval, formatSchedule } from "@/lib/format";
import { requirePageOrganization } from "@/lib/session";
import { ApiKeySection } from "./api-key-section";
import { EnableToggle } from "./enable-toggle";
import { MetricsChart } from "./metrics-chart";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

const TABS = [
  ["overview", "Overview"],
  ["runs", "Runs"],
  ["metrics", "Metrics"],
  ["incidents", "Incidents"],
  ["configuration", "Configuration"],
  ["integration", "Integration"],
] as const;

type Tab = (typeof TABS)[number][0];

function firstParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw?.trim()) return undefined;
  return raw;
}

function isTab(value: string | undefined): value is Tab {
  return TABS.some(([id]) => id === value);
}

export default async function AutomationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const session = await requirePageOrganization();
  const { slug } = await params;
  const resolved = await searchParams;
  const tabParam = firstParam(resolved.tab);
  const tab: Tab = isTab(tabParam) ? tabParam : "overview";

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
  if (canManageKeys || tab === "integration") {
    try {
      existingKeys = await listApiKeysForAutomation(db, actor, slug);
    } catch {
      existingKeys = [];
    }
  }

  const activeMissing = await findActiveIncident(
    db,
    actor.organizationId,
    automation.automationEnvironmentId,
    "missing",
  );
  const activeFailure = await findActiveIncident(
    db,
    actor.organizationId,
    automation.automationEnvironmentId,
    "failure",
  );
  const activeIncident = activeMissing ?? activeFailure;

  const runsQuery = listRunsQuerySchema.parse({
    status: firstParam(resolved.status),
    severity: firstParam(resolved.severity),
    sort: firstParam(resolved.sort),
    page: firstParam(resolved.page),
    pageSize: firstParam(resolved.pageSize),
    externalRunId: firstParam(resolved.externalRunId),
    sourceType: firstParam(resolved.sourceType),
    hasErrors: firstParam(resolved.hasErrors),
    hasWarnings: firstParam(resolved.hasWarnings),
  });

  const runs =
    tab === "runs"
      ? await listRunsForAutomation(db, actor, slug, runsQuery)
      : { items: [], total: 0, page: 1, pageSize: 20 };

  const metricNames =
    tab === "metrics" ? await getMetricNames(db, actor, automation.automationEnvironmentId) : [];
  const selectedMetric = firstParam(resolved.metric) ?? metricNames[0] ?? null;
  const rangeDays = Number(firstParam(resolved.rangeDays) ?? "7");
  const to = new Date();
  const from = new Date(to.getTime() - Math.max(1, rangeDays) * 24 * 60 * 60 * 1000);
  const metricSeries =
    tab === "metrics" && selectedMetric
      ? await getMetricSeries(db, actor, {
          automationEnvironmentId: automation.automationEnvironmentId,
          metricName: selectedMetric,
          from,
          to,
        })
      : null;

  const incidents =
    tab === "incidents"
      ? await listIncidents(db, actor, {
          scope: "all",
          automationSlug: slug,
          sort: "newest_opened",
          pageSize: 50,
        })
      : { items: [], total: 0 };

  const apiUrl = getServerEnv().API_URL;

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
              {automation.latestReportStatus ? (
                <Badge variant="secondary">Latest: {automation.latestReportStatus}</Badge>
              ) : null}
            </div>
            <p className="text-sm text-ink-500">
              {formatCategory(automation.category)} · {automation.environment.name} ·{" "}
              {automation.primaryOwner.name}
            </p>
            {automation.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {automation.tags.map((tag) => (
                  <Badge key={tag.id} variant="secondary">
                    {tag.name}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <HealthBadge health={automation.currentHealth} />
            <EnableToggle slug={automation.slug} enabled={automation.enabled} canEdit={canEdit} />
            <OpsRefresh />
          </div>
        </div>

        {activeIncident ? (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-red-800" data-testid="active-missing-incident">
                  Active {activeIncident.incidentType} incident · {activeIncident.status}
                </p>
                <p className="text-sm text-red-700">
                  Opened <RelativeTime value={activeIncident.openedAt} />
                </p>
              </div>
              <Button href={`/incidents/${activeIncident.id}`} variant="outline">
                View incident
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <nav
          aria-label="Automation sections"
          className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-2"
        >
          {TABS.map(([id, label]) => {
            const active = tab === id;
            return (
              <Link
                key={id}
                href={`/automations/${slug}?tab=${id}`}
                className={
                  active
                    ? "rounded-md bg-ink-900 px-3 py-1.5 text-sm font-medium text-white"
                    : "rounded-md px-3 py-1.5 text-sm font-medium text-ink-600 hover:bg-ink-100"
                }
                aria-current={active ? "page" : undefined}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {tab === "overview" ? (
          <div className="space-y-6">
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
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Overview</CardTitle>
                <CardDescription>
                  {automation.description || "No description provided."}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
                <Field label="Latest report">
                  {automation.latestReportAt ? (
                    <RelativeTime value={automation.latestReportAt} />
                  ) : (
                    "Never"
                  )}
                </Field>
                <Field label="Latest result">
                  <span data-testid="latest-report-status">
                    {automation.latestReportStatus ?? "—"}
                  </span>
                </Field>
                <Field label="First report">
                  {automation.firstReportAt ? (
                    <RelativeTime value={automation.firstReportAt} />
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Last success">
                  {automation.lastSuccessAt ? (
                    <RelativeTime value={automation.lastSuccessAt} />
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Last warning">
                  {automation.lastWarningAt ? (
                    <RelativeTime value={automation.lastWarningAt} />
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Last failure">
                  {automation.lastFailureAt ? (
                    <RelativeTime value={automation.lastFailureAt} />
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Next expected">
                  <span data-testid="next-expected">
                    {automation.nextExpectedAt ? (
                      <RelativeTime value={automation.nextExpectedAt} />
                    ) : (
                      "—"
                    )}
                  </span>
                </Field>
                <Field label="Missing deadline">
                  <span data-testid="missing-at">
                    {automation.missingAt ? <RelativeTime value={automation.missingAt} /> : "—"}
                  </span>
                </Field>
                <Field label="Interval">{formatInterval(automation.intervalSeconds)}</Field>
                <Field label="Grace period">{formatInterval(automation.gracePeriodSeconds)}</Field>
                <Field label="Timezone">{automation.timezone}</Field>
                <Field label="Monitoring start">
                  {automation.monitoringStartsAt ? (
                    <RelativeTime value={automation.monitoringStartsAt} />
                  ) : (
                    "Immediate"
                  )}
                </Field>
                <Field label="Message">{automation.latestReportMessage ?? "—"}</Field>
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
          </div>
        ) : null}

        {tab === "runs" ? (
          <Card>
            <CardHeader>
              <CardTitle>Run history</CardTitle>
              <CardDescription>
                {runs.total} run{runs.total === 1 ? "" : "s"} · server-paginated
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form method="get" className="grid gap-3 md:grid-cols-5">
                <input type="hidden" name="tab" value="runs" />
                <Select
                  name="status"
                  defaultValue={runsQuery.status ?? ""}
                  aria-label="Filter by status"
                >
                  <option value="">Any status</option>
                  <option value="success">Success</option>
                  <option value="warning">Warning</option>
                  <option value="failure">Failure</option>
                </Select>
                <Select name="sort" defaultValue={runsQuery.sort} aria-label="Sort runs">
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="longest_duration">Longest duration</option>
                  <option value="shortest_duration">Shortest duration</option>
                  <option value="errors_first">Errors first</option>
                </Select>
                <Select
                  name="hasErrors"
                  defaultValue={
                    runsQuery.hasErrors === undefined ? "" : String(runsQuery.hasErrors)
                  }
                  aria-label="Has errors"
                >
                  <option value="">Errors: any</option>
                  <option value="true">Has errors</option>
                  <option value="false">No errors</option>
                </Select>
                <Select
                  name="hasWarnings"
                  defaultValue={
                    runsQuery.hasWarnings === undefined ? "" : String(runsQuery.hasWarnings)
                  }
                  aria-label="Has warnings"
                >
                  <option value="">Warnings: any</option>
                  <option value="true">Has warnings</option>
                  <option value="false">No warnings</option>
                </Select>
                <Button type="submit">Apply</Button>
              </form>

              {runs.items.length === 0 ? (
                <p className="py-8 text-center text-ink-500">No runs match.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-ink-500">
                      <tr>
                        <th className="px-2 py-2">Received</th>
                        <th className="px-2 py-2">Status</th>
                        <th className="px-2 py-2">Severity</th>
                        <th className="px-2 py-2">Message</th>
                        <th className="px-2 py-2">Duration</th>
                        <th className="px-2 py-2">External ID</th>
                        <th className="px-2 py-2">Source</th>
                        <th className="px-2 py-2">E/W/M/A</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.items.map((run) => (
                        <tr key={run.id} className="border-t border-[var(--border)]">
                          <td className="px-2 py-2">
                            <Link
                              href={`/automations/${slug}/runs/${run.id}`}
                              className="font-medium hover:underline"
                            >
                              <RelativeTime value={run.receivedAt} />
                            </Link>
                          </td>
                          <td className="px-2 py-2">
                            <Badge variant="secondary">{run.status}</Badge>
                          </td>
                          <td className="px-2 py-2">{run.severity ?? "—"}</td>
                          <td className="max-w-[16rem] truncate px-2 py-2">{run.message ?? "—"}</td>
                          <td className="px-2 py-2">
                            {run.durationMs != null
                              ? formatDurationSeconds(Math.round(run.durationMs / 1000))
                              : "—"}
                          </td>
                          <td className="px-2 py-2">{run.externalRunId ?? "—"}</td>
                          <td className="px-2 py-2">{run.sourceType ?? "—"}</td>
                          <td className="px-2 py-2">
                            {run.errorsCount}/{run.warningsCount}/{run.metricsCount}/
                            {run.artifactsCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex gap-2">
                {runs.page > 1 ? (
                  <Button
                    href={`/automations/${slug}?tab=runs&page=${runs.page - 1}&sort=${runsQuery.sort}`}
                    variant="outline"
                  >
                    Previous
                  </Button>
                ) : null}
                {runs.page * runs.pageSize < runs.total ? (
                  <Button
                    href={`/automations/${slug}?tab=runs&page=${runs.page + 1}&sort=${runsQuery.sort}`}
                    variant="outline"
                  >
                    Next
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {tab === "metrics" ? (
          <Card>
            <CardHeader>
              <CardTitle>Metrics</CardTitle>
              <CardDescription>Numeric custom metrics over time.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {metricNames.length === 0 ? (
                <p className="py-8 text-center text-ink-500">No numeric metrics yet.</p>
              ) : (
                <>
                  <form method="get" className="grid gap-3 md:grid-cols-3">
                    <input type="hidden" name="tab" value="metrics" />
                    <Select
                      name="metric"
                      defaultValue={selectedMetric ?? ""}
                      aria-label="Metric name"
                    >
                      {metricNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      name="rangeDays"
                      defaultValue={String(rangeDays)}
                      aria-label="Time range"
                    >
                      <option value="1">Last 24 hours</option>
                      <option value="7">Last 7 days</option>
                      <option value="30">Last 30 days</option>
                    </Select>
                    <Button type="submit">Apply</Button>
                  </form>
                  {metricSeries ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-4 text-sm">
                        <Field label="Latest">
                          {metricSeries.latest ?? "—"}
                          {metricSeries.unit ? ` ${metricSeries.unit}` : ""}
                        </Field>
                        <Field label="Min">
                          {metricSeries.min ?? "—"}
                          {metricSeries.unit ? ` ${metricSeries.unit}` : ""}
                        </Field>
                        <Field label="Max">
                          {metricSeries.max ?? "—"}
                          {metricSeries.unit ? ` ${metricSeries.unit}` : ""}
                        </Field>
                        <Field label="Average">
                          {metricSeries.average != null ? metricSeries.average.toFixed(2) : "—"}
                          {metricSeries.unit ? ` ${metricSeries.unit}` : ""}
                        </Field>
                      </div>
                      <MetricsChart
                        points={metricSeries.points}
                        metricName={metricSeries.metricName}
                        unit={metricSeries.unit}
                      />
                    </>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        ) : null}

        {tab === "incidents" ? (
          <div className="space-y-3">
            {incidents.items.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-ink-500">
                  No incidents for this automation.
                </CardContent>
              </Card>
            ) : (
              incidents.items.map((incident) => (
                <Card key={incident.id}>
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                      <CardTitle>
                        <Link href={`/incidents/${incident.id}`} className="hover:underline">
                          {incident.title}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        Opened <RelativeTime value={incident.openedAt} />
                        {incident.resolvedAt ? (
                          <>
                            {" "}
                            · Resolved <RelativeTime value={incident.resolvedAt} />
                          </>
                        ) : null}
                      </CardDescription>
                    </div>
                    <div className="flex gap-2">
                      <Badge variant="secondary">{incident.incidentType}</Badge>
                      <Badge variant="muted">{incident.status}</Badge>
                    </div>
                  </CardHeader>
                </Card>
              ))
            )}
          </div>
        ) : null}

        {tab === "configuration" ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ownership</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <Field label="Owner">
                  {automation.primaryOwner.name} ({automation.primaryOwner.email})
                </Field>
                <Field label="Team">{automation.team?.name ?? "None"}</Field>
                <Field label="Category">{formatCategory(automation.category)}</Field>
                <Field label="Tags">
                  {automation.tags.length ? automation.tags.map((t) => t.name).join(", ") : "None"}
                </Field>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Schedule & monitoring</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <Field label="Schedule">
                  {formatSchedule(automation.intervalSeconds, automation.gracePeriodSeconds)}
                </Field>
                <Field label="Interval">{formatInterval(automation.intervalSeconds)}</Field>
                <Field label="Grace">{formatInterval(automation.gracePeriodSeconds)}</Field>
                <Field label="Timezone">{automation.timezone}</Field>
                <Field label="Enabled">{automation.enabled ? "Yes" : "No"}</Field>
                <Field label="Monitoring">
                  {automation.monitoringEnabled ? "Enabled" : "Disabled"}
                </Field>
                <Field label="Monitoring start">
                  {automation.monitoringStartsAt ?? "Immediate"}
                </Field>
                <Field label="Max runtime">
                  {automation.maxRuntimeSeconds != null
                    ? formatInterval(automation.maxRuntimeSeconds)
                    : "Not set"}
                </Field>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {tab === "integration" ? (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Reporting endpoint</CardTitle>
                <CardDescription>
                  Send finished-run reports to this organization endpoint.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Field label="Endpoint">{`${apiUrl}/api/v1/reports`}</Field>
                <p className="text-ink-500">
                  Authenticate with an automation-scoped API key. Secrets are never shown after
                  creation.
                </p>
              </CardContent>
            </Card>
            {canManageKeys ? (
              <ApiKeySection
                automationSlug={automation.slug}
                environmentId={automation.environment.id}
                environmentName={automation.environment.name}
                apiUrl={apiUrl}
                existingKeys={existingKeys}
              />
            ) : (
              <Card>
                <CardContent className="py-8 text-center text-ink-500">
                  API key management requires admin role.
                </CardContent>
              </Card>
            )}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-1 font-medium text-ink-900">{children}</p>
    </div>
  );
}
