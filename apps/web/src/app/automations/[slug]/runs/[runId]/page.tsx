import { notFound } from "next/navigation";
import { getAdjacentRuns, getRunDetails } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { RelativeTime } from "@/components/relative-time";
import { SafeJson } from "@/components/safe-json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RunDetailsPage({
  params,
}: {
  params: Promise<{ slug: string; runId: string }>;
}) {
  const session = await requirePageOrganization();
  const { slug, runId } = await params;
  const { db } = getDb();
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const run = await getRunDetails(db, session.organization!.id, runId);

  if (!run || run.automation.slug !== slug) {
    notFound();
  }

  const adjacent = await getAdjacentRuns(db, actor, run.id);
  const source = (run.source ?? {}) as Record<string, unknown>;
  const git = (run.git ?? {}) as Record<string, unknown>;

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div className="space-y-2">
          <Button
            variant="ghost"
            href={`/automations/${slug}`}
            className="h-auto px-0 text-ink-500"
          >
            ← Back to automation
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Run details</h1>
            <Badge variant="secondary">{run.status}</Badge>
            {run.severity ? <Badge variant="muted">{run.severity}</Badge> : null}
          </div>
          <p className="text-sm text-ink-500">
            {run.automation.name} · {run.environment.name}
          </p>
          <div className="flex flex-wrap gap-2">
            {adjacent.previousId ? (
              <Button
                href={`/automations/${slug}/runs/${adjacent.previousId}`}
                variant="outline"
                aria-label="Previous run"
              >
                Previous run
              </Button>
            ) : null}
            {adjacent.nextId ? (
              <Button
                href={`/automations/${slug}/runs/${adjacent.nextId}`}
                variant="outline"
                aria-label="Next run"
              >
                Next run
              </Button>
            ) : null}
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
            <CardDescription>Trusted server receive time controls health ordering.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Message</p>
              <p className="mt-1 font-medium">{run.message}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Summary</p>
              <p className="mt-1 font-medium">{run.summary ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Received at
              </p>
              <p className="mt-1 font-medium">
                <RelativeTime value={run.receivedAt} />
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                External run ID
              </p>
              <p className="mt-1 font-medium">{run.externalRunId ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Source</p>
              <p className="mt-1 font-medium">
                {source.type ? String(source.type) : "—"}
                {source.url ? ` · ${String(source.url)}` : ""}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Git</p>
              <p className="mt-1 font-medium">
                {git.branch ? String(git.branch) : "—"}
                {git.sha ? ` · ${String(git.sha).slice(0, 12)}` : ""}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Duration</p>
              <p className="mt-1 font-medium">
                {run.durationMs !== null ? `${run.durationMs} ms` : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Client started
              </p>
              <p className="mt-1 font-medium">{run.clientStartedAt?.toISOString() ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Client finished
              </p>
              <p className="mt-1 font-medium">{run.clientFinishedAt?.toISOString() ?? "—"}</p>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Metrics</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {run.metrics.length === 0 ? (
                <p className="text-ink-500">No metrics</p>
              ) : (
                run.metrics.map((metric) => (
                  <div
                    key={metric.id}
                    className="flex justify-between gap-4 border-b border-[var(--border)] py-2"
                  >
                    <span>{metric.name}</span>
                    <span className="font-medium">
                      {metric.numericValue ?? metric.textValue}
                      {metric.unit ? ` ${metric.unit}` : ""}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Errors & warnings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {run.errors.length === 0 && run.warnings.length === 0 ? (
                <p className="text-ink-500">None</p>
              ) : null}
              {run.errors.map((error) => (
                <div key={error.id}>
                  <p className="font-medium text-red-700">
                    {error.code ? `${error.code}: ` : ""}
                    {error.message}
                  </p>
                </div>
              ))}
              {run.warnings.map((warning) => (
                <div key={warning.id}>
                  <p className="font-medium text-amber-800">
                    {warning.code ? `${warning.code}: ` : ""}
                    {warning.message}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Artifacts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {run.artifacts.length === 0 ? (
              <p className="text-ink-500">No artifacts</p>
            ) : (
              run.artifacts.map((artifact) => (
                <div key={artifact.id}>
                  <p className="font-medium">
                    {artifact.name} ({artifact.type})
                  </p>
                  <p className="break-all text-ink-500">{artifact.url}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Metadata</CardTitle>
            </CardHeader>
            <CardContent>
              <SafeJson value={run.metadata} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Payload</CardTitle>
            </CardHeader>
            <CardContent>
              <SafeJson value={run.payload} />
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
