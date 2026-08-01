import Link from "next/link";
import { canCreateAutomation } from "@automon/auth";
import { AUTOMATION_CATEGORIES, listAutomationsQuerySchema } from "@automon/contracts";
import { listAutomations, listEnvironments, listTags } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { formatCategory, formatInterval, formatSchedule } from "@/lib/format";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  return raw;
}

function buildQuery(current: SearchParams, updates: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) {
    const v = firstParam(value);
    if (v) {
      params.set(key, v);
    }
  }
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || value === "") {
      params.delete(key);
    } else {
      params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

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
    enabled: firstParam(resolvedParams.enabled),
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
              Monitor scheduled jobs and track health across environments.
            </p>
          </div>
          {canCreate ? <Button href="/automations/new">Create automation</Button> : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>Search and narrow the automation list.</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="get" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Search</span>
                <Input name="q" defaultValue={query.q ?? ""} placeholder="Name contains…" />
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Environment</span>
                <Select name="environmentId" defaultValue={query.environmentId ?? ""}>
                  <option value="">All environments</option>
                  {environments.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Category</span>
                <Select name="category" defaultValue={query.category ?? ""}>
                  <option value="">All categories</option>
                  {AUTOMATION_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {formatCategory(category)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Tag</span>
                <Select name="tag" defaultValue={query.tag ?? ""}>
                  <option value="">All tags</option>
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.name}>
                      {tag.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Enabled</span>
                <Select
                  name="enabled"
                  defaultValue={query.enabled === undefined ? "" : query.enabled ? "true" : "false"}
                >
                  <option value="">Any status</option>
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </Select>
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium text-ink-700">Sort</span>
                <Select name="sort" defaultValue={query.sort}>
                  <option value="name_asc">Name (A–Z)</option>
                  <option value="name_desc">Name (Z–A)</option>
                </Select>
              </label>
              <div className="flex items-end gap-2 md:col-span-2 lg:col-span-3">
                <Button type="submit">Apply filters</Button>
                <Button variant="outline" href="/automations">
                  Clear
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {result.items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center">
              <p className="text-lg font-medium text-ink-900">No automations found</p>
              <p className="mt-2 text-sm text-ink-500">
                {query.q || query.category || query.environmentId || query.tag
                  ? "Try adjusting your filters."
                  : "Create your first automation to start monitoring."}
              </p>
              {canCreate ? (
                <Button className="mt-6" href="/automations/new">
                  Create automation
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {result.items.map((item) => (
              <Link key={item.id} href={`/automations/${item.slug}`}>
                <Card className="transition hover:border-accent/40 hover:shadow-md">
                  <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold text-ink-950">{item.name}</h2>
                        {!item.enabled ? <Badge variant="muted">Disabled</Badge> : null}
                      </div>
                      <p className="text-sm text-ink-500">
                        {formatCategory(item.category)} · {item.environment.name} ·{" "}
                        {item.primaryOwner.name}
                      </p>
                      <p className="text-sm text-ink-500">
                        {formatSchedule(item.intervalSeconds, item.gracePeriodSeconds)}
                      </p>
                      {item.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {item.tags.map((tag) => (
                            <Badge key={tag.id} variant="secondary">
                              {tag.name}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                      <HealthBadge health={item.currentHealth} />
                      <span className="text-xs text-ink-500">
                        Latest report: {item.latestReportLabel}
                      </span>
                      <span className="text-xs text-ink-500">
                        Interval {formatInterval(item.intervalSeconds)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}

        {result.total > result.pageSize ? (
          <div className="flex items-center justify-between text-sm text-ink-500">
            <p>
              Page {result.page} of {totalPages} · {result.total} total
            </p>
            <div className="flex gap-2">
              {result.page > 1 ? (
                <Button
                  variant="outline"
                  size="sm"
                  href={`/automations${buildQuery(resolvedParams, {
                    page: String(result.page - 1),
                  })}`}
                >
                  Previous
                </Button>
              ) : null}
              {result.page < totalPages ? (
                <Button
                  variant="outline"
                  size="sm"
                  href={`/automations${buildQuery(resolvedParams, {
                    page: String(result.page + 1),
                  })}`}
                >
                  Next
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
