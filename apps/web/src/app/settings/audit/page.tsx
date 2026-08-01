import { listAuditQuerySchema } from "@automon/contracts";
import { listAuditLogs } from "@automon/domain";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requirePageOrganization();
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const query = listAuditQuerySchema.parse({
    actorId: first(params.actorId),
    action: first(params.action),
    resourceType: first(params.resourceType),
    page: first(params.page),
    pageSize: first(params.pageSize),
  });
  const { db } = getDb();
  const result = await listAuditLogs(
    db,
    {
      userId: session.user.id,
      organizationId: session.organization!.id,
      role: session.organization!.role,
    },
    query,
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Audit log</CardTitle>
          <CardDescription>
            Sensitive admin actions. Secrets are never stored in audit metadata.
          </CardDescription>
        </CardHeader>
      </Card>
      {result.items.map((item) => (
        <Card key={item.id}>
          <CardHeader>
            <CardTitle className="text-base">{item.action}</CardTitle>
            <CardDescription>
              {item.resourceType}
              {item.resourceId ? ` · ${item.resourceId}` : ""} · {item.createdAt}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded bg-ink-50 p-3 text-xs">
              {JSON.stringify(item.metadata, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
