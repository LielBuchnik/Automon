"use client";

import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatDurationSeconds,
  formatSuccessRate,
  type DashboardSummary,
} from "@automon/domain/ops";
import { HealthBadge } from "@/components/health-badge";
import { LastUpdated } from "@/components/last-updated";
import { RelativeTime } from "@/components/relative-time";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useOpsPoll } from "@/hooks/use-ops-poll";

type DashboardResponse = { data: DashboardSummary; updatedAt: string };

export function DashboardClient({ initial }: { initial: DashboardResponse }) {
  const query = useOpsPoll<DashboardResponse>(["dashboard"], "/api/dashboard");
  const payload = query.data ?? initial;
  const { data } = payload;
  const updatedAt = new Date(payload.updatedAt);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Dashboard</h1>
          <p className="mt-1 text-ink-500">
            Organization health, attention queue, and recent activity.
          </p>
        </div>
        <LastUpdated
          updatedAt={updatedAt}
          onRefresh={() => void query.refetch()}
          isFetching={query.isFetching}
        />
      </div>

      {query.isError ? (
        <Card>
          <CardContent className="py-6 text-sm text-red-700">
            Unable to refresh dashboard. Showing last successful load.
          </CardContent>
        </Card>
      ) : null}

      <section
        aria-label="Summary counts"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5"
      >
        <StatCard label="Total" icon="Σ" count={data.counts.total} href="/automations" />
        <StatCard
          label="Healthy"
          icon="✓"
          count={data.counts.healthy}
          href="/automations?health=healthy"
          tone="success"
        />
        <StatCard
          label="Warning"
          icon="!"
          count={data.counts.warning}
          href="/automations?health=warning"
          tone="warning"
        />
        <StatCard
          label="Failing"
          icon="✕"
          count={data.counts.failing}
          href="/automations?health=failing"
          tone="danger"
        />
        <StatCard
          label="Delayed"
          icon="⏱"
          count={data.counts.delayed}
          href="/automations?health=delayed"
          tone="warning"
        />
        <StatCard
          label="Missing"
          icon="○"
          count={data.counts.missing}
          href="/automations?health=missing"
          tone="danger"
        />
        <StatCard
          label="Disabled"
          icon="—"
          count={data.counts.disabled}
          href="/automations?health=disabled"
          tone="muted"
        />
        <StatCard
          label="Maintenance"
          icon="⚙"
          count={data.counts.maintenance}
          href="/automations?health=maintenance"
          tone="muted"
        />
        <StatCard label="Reports (24h)" icon="↗" count={data.reportsLast24h} />
        <StatCard
          label="Incidents (24h)"
          icon="⚠"
          count={data.incidentsOpenedLast24h}
          href="/incidents"
        />
        <StatCard label="Recoveries (24h)" icon="↻" count={data.recoveriesLast24h} />
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Requires attention</CardTitle>
            <CardDescription>
              Missing, failing, delayed, then warning — most recent first within rank.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.requiresAttention.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-500">
                Nothing needs attention right now.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-ink-500">
                    <tr>
                      <th className="px-2 py-2">Automation</th>
                      <th className="px-2 py-2">Health</th>
                      <th className="px-2 py-2">Last report</th>
                      <th className="px-2 py-2">Expected</th>
                      <th className="px-2 py-2">Overdue</th>
                      <th className="px-2 py-2">Owner</th>
                      <th className="px-2 py-2">Incident</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.requiresAttention.map((item) => (
                      <tr
                        key={item.automationEnvironmentId}
                        className="border-t border-[var(--border)]"
                      >
                        <td className="px-2 py-3">
                          <Link
                            href={`/automations/${item.slug}`}
                            className="font-medium hover:underline"
                          >
                            {item.name}
                          </Link>
                          <p className="text-xs text-ink-500">{item.environment}</p>
                          {item.tags.length ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {item.tags.map((tag) => (
                                <Badge key={tag} variant="secondary">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-2 py-3">
                          <HealthBadge health={item.health} />
                        </td>
                        <td className="px-2 py-3">
                          <RelativeTime value={item.lastReportAt} />
                        </td>
                        <td className="px-2 py-3">
                          <RelativeTime value={item.nextExpectedAt} />
                        </td>
                        <td className="px-2 py-3">
                          {item.overdueSeconds != null
                            ? formatDurationSeconds(item.overdueSeconds)
                            : "—"}
                        </td>
                        <td className="px-2 py-3">{item.ownerName}</td>
                        <td className="px-2 py-3">
                          {item.activeIncident ? (
                            <Link
                              href={`/incidents/${item.activeIncident.id}`}
                              className="text-accent hover:underline"
                            >
                              {item.activeIncident.incidentType} · {item.activeIncident.status}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Incidents and notable run outcomes.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentActivity.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-500">No recent activity.</p>
            ) : (
              data.recentActivity.slice(0, 12).map((event) => (
                <div
                  key={`${event.id}-${event.eventType}`}
                  className="border-b border-[var(--border)] pb-2 text-sm"
                >
                  <p className="font-medium">{event.title}</p>
                  <p className="text-xs text-ink-500">
                    <RelativeTime value={event.createdAt} />
                    {event.automationSlug ? (
                      <>
                        {" · "}
                        <Link
                          href={`/automations/${event.automationSlug}`}
                          className="hover:underline"
                        >
                          {event.automationSlug}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent recoveries</CardTitle>
            <CardDescription>Reporting resumed after missing or failure incidents.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentRecoveries.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-500">
                No recoveries in the last 7 days.
              </p>
            ) : (
              data.recentRecoveries.map((item) => (
                <div key={item.id} className="border-b border-[var(--border)] pb-3 text-sm">
                  <Link
                    href={`/automations/${item.automationSlug}`}
                    className="font-medium hover:underline"
                  >
                    {item.automationName}
                  </Link>
                  <p className="text-ink-500">
                    {item.environmentName} · <RelativeTime value={item.recoveredAt} />
                    {item.durationSeconds != null
                      ? ` · lasted ${formatDurationSeconds(item.durationSeconds)}`
                      : null}
                  </p>
                  <p className="text-xs text-ink-500">
                    Health now: {item.resultingHealth ?? "—"}
                    {item.resolutionRunId ? ` · run ${item.resolutionRunId.slice(0, 8)}` : null}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Operational trends</CardTitle>
            <CardDescription>Last 7 days · reports by hour and result mix.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="h-48" aria-label="Reports received by hour chart">
              {data.trends.reportsByHour.length === 0 ? (
                <p className="py-12 text-center text-sm text-ink-500">No report trend data yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trends.reportsByHour}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="hour"
                      tickFormatter={(value) =>
                        new Date(value).getHours().toString().padStart(2, "0")
                      }
                    />
                    <YAxis allowDecimals={false} />
                    <Tooltip labelFormatter={(value) => new Date(String(value)).toLocaleString()} />
                    <Line
                      type="monotone"
                      dataKey="count"
                      stroke="#0f766e"
                      strokeWidth={2}
                      dot={false}
                      name="Reports"
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="h-40" aria-label="Result distribution chart">
              {data.trends.resultDistribution.length === 0 ? (
                <p className="text-center text-sm text-ink-500">No result distribution yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trends.resultDistribution}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="status" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#334155" name="Runs" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <p className="text-xs text-ink-500">
              Success-rate convention elsewhere: {formatSuccessRate(0.982, 1284)} over the last 7
              days.
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
