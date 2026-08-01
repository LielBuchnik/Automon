import Link from "next/link";
import { canCreateAutomation } from "@automon/auth";
import { AUTOMATION_CATEGORIES, listAutomationsQuerySchema } from "@automon/contracts";
import {
  formatDurationSeconds,
  formatSuccessRate,
  listAutomations,
  listEnvironments,
  listTags,
} from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { OpsRefresh } from "@/components/ops-refresh";
import { RelativeTime } from "@/components/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { formatCategory } from "@/lib/format";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.trim() === "") return undefined;
  return raw;
}

function buildQuery(current: SearchParams, updates: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) {
    const v = firstParam(value);
    if (v) params.set(key, v);
  }
  for (const [key, value] of Object.entries(updates)) {
    if (!value) params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

const quickFilters = [
  ["all", "All"],
  ["attention", "Requires attention"],
  ["missing", "Missing"],
  ["failing", "Failing"],
  ["delayed", "Delayed"],
  ["warning", "Warning"],
  ["healthy", "Healthy"],
  ["disabled", "Disabled"],
  ["maintenance", "Maintenance"],
  ["mine", "My automations"],
  ["production", "Production"],
] as const;

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await requirePageOrganization();
  const resolvedParams = await searchParams;
  const query = listAutomationsQuerySchema.parse({
    q: firstParam(resolvedParams.q),
    environmentId: firstParam(resolvedParams.environmentId),
    category: firstParam(resolvedParams.category),
    tag: firstParam(resolvedParams.tag),
    ownerId: firstParam(resolvedParams.ownerId),
    enabled: firstParam(resolvedParams.enabled),
    health: firstParam(resolvedParams.health),
    latestStatus: firstParam(resolvedParams.latestStatus),
    activeIncident: firstParam(resolvedParams.activeIncident),
    quick: firstParam(resolvedParams.quick) ?? firstParam(resolvedParams.health) ?? "all",
    sort: firstParam(resolvedParams.sort),
    page: firstParam(resolvedParams.page),
    pageSize: firstParam(resolvedParams.pageSize),
  });

  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };

  const { db } = getDb();
  const [result, environments, tags] = await Promise.all([
    listAutomations(db, actor, query),
    listEnvironments(db, actor),
    listTags(db, actor),
  ]);

  const canCreate = canCreateAutomation(session.organization!.role);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Automations</h1>
            <p className="mt-1 text-ink-500">
              Server-filtered operational table. Success rate uses the last 7 days.
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <OpsRefresh />
            {canCreate ? <Button href="/automations/new">Create automation</Button> : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Quick filters">
          {quickFilters.map(([value, label]) => {
            const active = (query.quick ?? "all") === value;
            return (
              <Link
                key={value}
                href={`/automations${buildQuery(resolvedParams, { quick: value === "all" ? undefined : value, health: undefined, page: "1" })}`}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                  active ? "bg-accent-soft text-accent" : "bg-ink-50 text-ink-600 hover:bg-ink-100"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>
              All filters are represented in the URL and are bookmarkable.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form method="get" className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="q"
                >
                  Search
                </label>
                <Input
                  id="q"
                  name="q"
                  defaultValue={query.q ?? ""}
                  placeholder="Name, tag, owner…"
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="health"
                >
                  Health
                </label>
                <Select id="health" name="health" defaultValue={query.health ?? ""}>
                  <option value="">Any</option>
                  {[
                    "missing",
                    "failing",
                    "delayed",
                    "warning",
                    "healthy",
                    "disabled",
                    "maintenance",
                    "unknown",
                  ].map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="environmentId"
                >
                  Environment
                </label>
                <Select
                  id="environmentId"
                  name="environmentId"
                  defaultValue={query.environmentId ?? ""}
                >
                  <option value="">Any</option>
                  {environments.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="category"
                >
                  Category
                </label>
                <Select id="category" name="category" defaultValue={query.category ?? ""}>
                  <option value="">Any</option>
                  {AUTOMATION_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {formatCategory(category)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="tag"
                >
                  Tag
                </label>
                <Select id="tag" name="tag" defaultValue={query.tag ?? ""}>
                  <option value="">Any</option>
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.slug}>
                      {tag.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="enabled"
                >
                  Enabled
                </label>
                <Select
                  id="enabled"
                  name="enabled"
                  defaultValue={query.enabled === undefined ? "" : String(query.enabled)}
                >
                  <option value="">Any</option>
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold uppercase text-ink-500"
                  htmlFor="sort"
                >
                  Sort
                </label>
                <Select id="sort" name="sort" defaultValue={query.sort}>
                  <option value="attention">Attention first</option>
                  <option value="failing_first">Failing first</option>
                  <option value="missing_first">Missing first</option>
                  <option value="warning_first">Warning first</option>
                  <option value="latest_report">Latest report</option>
                  <option value="oldest_report">Oldest report</option>
                  <option value="most_overdue">Most overdue</option>
                  <option value="lowest_success_rate">Lowest success rate</option>
                  <option value="longest_avg_duration">Longest avg duration</option>
                  <option value="next_expected">Next expected</option>
                  <option value="name_asc">A–Z</option>
                  <option value="name_desc">Z–A</option>
                </Select>
              </div>
              {query.quick && query.quick !== "all" ? (
                <input type="hidden" name="quick" value={query.quick} />
              ) : null}
              <div className="flex items-end">
                <Button type="submit">Apply filters</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {result.items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-ink-500">
              {result.total === 0 && !query.q && !query.health && query.quick === "all"
                ? "No automations yet. Create one to start monitoring."
                : "No automations match these filters."}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="min-w-full text-left text-sm" data-testid="automations-table">
                <thead className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-4 py-3">Health</th>
                    <th className="px-4 py-3">Automation</th>
                    <th className="px-4 py-3">Env</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Latest report</th>
                    <th className="px-4 py-3">Next expected</th>
                    <th className="px-4 py-3">Overdue</th>
                    <th className="px-4 py-3">Success (7d)</th>
                    <th className="px-4 py-3">Incident</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item) => (
                    <tr
                      key={item.automationEnvironmentId}
                      className="border-b border-[var(--border)]"
                    >
                      <td className="px-4 py-3">
                        <HealthBadge health={item.currentHealth} />
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/automations/${item.slug}`}
                          className="font-medium hover:underline"
                        >
                          {item.name}
                        </Link>
                        <p className="text-xs text-ink-500">
                          {formatCategory(item.category)}
                          {!item.enabled ? " · disabled" : ""}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {item.tags.map((tag) => (
                            <Badge key={tag.id} variant="secondary">
                              {tag.name}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">{item.environment.name}</td>
                      <td className="px-4 py-3">{item.primaryOwner.name}</td>
                      <td className="px-4 py-3">
                        <RelativeTime value={item.latestReportAt} />
                        <p className="text-xs text-ink-500">{item.latestReportStatus ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <RelativeTime value={item.nextExpectedAt} />
                      </td>
                      <td className="px-4 py-3">
                        {item.overdueSeconds != null
                          ? formatDurationSeconds(item.overdueSeconds)
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        {formatSuccessRate(item.successRate, item.runCount)}
                      </td>
                      <td className="px-4 py-3">
                        {item.activeIncident ? (
                          <Link
                            href={`/incidents/${item.activeIncident.id}`}
                            className="text-accent hover:underline"
                          >
                            {item.activeIncident.incidentType}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        <div className="flex items-center justify-between text-sm text-ink-500">
          <p>
            Page {result.page} of {totalPages} · {result.total} total
          </p>
          <div className="flex gap-2">
            <Button
              href={`/automations${buildQuery(resolvedParams, {
                page: String(Math.max(1, result.page - 1)),
              })}`}
              variant="outline"
              aria-disabled={result.page <= 1}
            >
              Previous
            </Button>
            <Button
              href={`/automations${buildQuery(resolvedParams, {
                page: String(Math.min(totalPages, result.page + 1)),
              })}`}
              variant="outline"
              aria-disabled={result.page >= totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
