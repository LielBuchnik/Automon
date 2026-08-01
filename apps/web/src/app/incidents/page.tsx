import Link from "next/link";
import { canEditContent } from "@automon/auth";
import { listIncidentsQuerySchema } from "@automon/contracts";
import { formatDurationSeconds, listIncidents } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { OpsRefresh } from "@/components/ops-refresh";
import { RelativeTime } from "@/components/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { AcknowledgeButton } from "./acknowledge-button";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw?.trim()) return undefined;
  return raw;
}

export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await requirePageOrganization();
  const params = await searchParams;
  const query = listIncidentsQuerySchema.parse({
    scope: firstParam(params.scope),
    incidentType: firstParam(params.incidentType),
    status: firstParam(params.status),
    severity: firstParam(params.severity),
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
  const result = await listIncidents(db, actor, query);
  const canAck = canEditContent(session.organization!.role);
  const now = Date.now();

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Incidents</h1>
            <p className="mt-1 text-ink-500">
              Active and historical incidents for this organization.
            </p>
          </div>
          <OpsRefresh />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>URL-backed incident filters.</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="get" className="grid gap-4 md:grid-cols-4">
              <Select name="scope" defaultValue={query.scope} aria-label="Incident scope">
                <option value="active">Active</option>
                <option value="resolved">Resolved</option>
                <option value="all">All</option>
              </Select>
              <Select
                name="incidentType"
                defaultValue={query.incidentType ?? ""}
                aria-label="Incident type"
              >
                <option value="">Any type</option>
                <option value="missing">Missing</option>
                <option value="failure">Failure</option>
                <option value="warning">Warning</option>
                <option value="stuck">Stuck</option>
              </Select>
              <Select name="sort" defaultValue={query.sort} aria-label="Sort incidents">
                <option value="newest_opened">Newest opened</option>
                <option value="oldest_open">Oldest open</option>
                <option value="longest_active">Longest active</option>
                <option value="recently_resolved">Recently resolved</option>
                <option value="severity">Severity</option>
                <option value="name_asc">A–Z</option>
              </Select>
              <Button type="submit">Apply</Button>
            </form>
          </CardContent>
        </Card>

        {result.items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-ink-500">
              No incidents match.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {result.items.map((incident) => {
              const end = incident.resolvedAt?.getTime() ?? now;
              const durationSec = Math.max(
                0,
                Math.floor((end - incident.openedAt.getTime()) / 1000),
              );
              return (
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
                      <Badge variant="muted">{incident.severity}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-ink-500">
                      Opened <RelativeTime value={incident.openedAt} /> · Duration{" "}
                      {formatDurationSeconds(durationSec)}
                    </p>
                    {canAck && incident.status === "open" ? (
                      <AcknowledgeButton incidentId={incident.id} />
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
