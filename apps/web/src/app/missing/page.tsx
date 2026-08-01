import Link from "next/link";
import { canEditContent } from "@automon/auth";
import { listMissingQuerySchema } from "@automon/contracts";
import { formatDurationSeconds, listMissingAutomations } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { HealthBadge } from "@/components/health-badge";
import { OpsRefresh } from "@/components/ops-refresh";
import { RelativeTime } from "@/components/relative-time";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { AcknowledgeButton } from "../incidents/acknowledge-button";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw?.trim()) return undefined;
  return raw;
}

export default async function MissingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await requirePageOrganization();
  const params = await searchParams;
  const query = listMissingQuerySchema.parse({
    q: firstParam(params.q),
    ownerId: firstParam(params.ownerId),
    environmentId: firstParam(params.environmentId),
    tag: firstParam(params.tag),
    sort: firstParam(params.sort),
    page: firstParam(params.page),
    pageSize: firstParam(params.pageSize),
  });
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const { db } = getDb();
  const result = await listMissingAutomations(db, actor, query);
  const canAck = canEditContent(session.organization!.role);
  const now = Date.now();

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Missing reports</h1>
            <p className="mt-1 text-ink-500">
              Automations past their missing deadline with active monitoring.
            </p>
          </div>
          <OpsRefresh />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>Search and sort missing automations.</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="get" className="grid gap-4 md:grid-cols-4">
              <Input
                name="q"
                defaultValue={query.q ?? ""}
                placeholder="Search…"
                aria-label="Search missing"
              />
              <Select name="sort" defaultValue={query.sort} aria-label="Sort missing">
                <option value="most_overdue">Most overdue</option>
                <option value="newest_missing">Newest missing</option>
                <option value="name_asc">A–Z</option>
              </Select>
              <Button type="submit">Apply</Button>
            </form>
          </CardContent>
        </Card>

        {result.items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-ink-500">
              No missing automations right now.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {result.items.map((row) => {
              const slug = String(row.automation_slug);
              const missingAt = row.missing_at ? new Date(String(row.missing_at)) : null;
              const overdue = missingAt
                ? Math.max(0, Math.floor((now - missingAt.getTime()) / 1000))
                : null;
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
                        <RelativeTime
                          value={row.last_report_at ? String(row.last_report_at) : null}
                        />
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Expected</p>
                      <p className="font-medium">
                        <RelativeTime
                          value={row.next_expected_at ? String(row.next_expected_at) : null}
                        />
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Missing since</p>
                      <p className="font-medium">
                        <RelativeTime value={row.missing_at ? String(row.missing_at) : null} />
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Overdue</p>
                      <p className="font-medium">
                        {overdue != null ? formatDurationSeconds(overdue) : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Incident</p>
                      <p className="font-medium">
                        {row.incident_id ? (
                          <Link
                            href={`/incidents/${String(row.incident_id)}`}
                            className="hover:underline"
                          >
                            {String(row.incident_status)}
                          </Link>
                        ) : (
                          "none"
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-ink-500">Acknowledged</p>
                      <p className="font-medium">
                        {row.incident_acknowledged_at ? (
                          <RelativeTime value={String(row.incident_acknowledged_at)} />
                        ) : (
                          "No"
                        )}
                      </p>
                    </div>
                    {canAck && row.incident_id && row.incident_status === "open" ? (
                      <div className="sm:col-span-2">
                        <AcknowledgeButton incidentId={String(row.incident_id)} />
                      </div>
                    ) : null}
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
