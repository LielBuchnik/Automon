import { canManageApiKeys } from "@automon/auth";
import { listOrganizationApiKeys } from "@automon/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { KeyActions } from "./key-actions";

export const dynamic = "force-dynamic";

export default async function ApiKeysSettingsPage() {
  const session = await requirePageOrganization();
  const { db } = getDb();
  const keys = await listOrganizationApiKeys(db, {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  });
  const canManage = canManageApiKeys(session.organization!.role);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>API keys</CardTitle>
          <CardDescription>
            Rotate with overlap or revoke immediately. Secrets are never shown again after
            create/rotate.
          </CardDescription>
        </CardHeader>
      </Card>
      {keys.map((key) => (
        <Card key={key.id} data-testid={`api-key-card-${key.name}`}>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base">{key.name}</CardTitle>
              <CardDescription>
                {key.automationName} · {key.environmentName} ·{" "}
                <code className="text-xs">{key.keyId.slice(0, 8)}…</code>
              </CardDescription>
            </div>
            <Badge variant="muted">{key.status}</Badge>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-ink-500">
            <p>
              Created {key.createdAt}
              {key.lastUsedAt ? ` · Last used ${key.lastUsedAt}` : " · Never used"}
              {key.expiresAt ? ` · Expires ${key.expiresAt}` : ""}
            </p>
            {key.replacedByKeyId ? <p>Replaced by {key.replacedByKeyId.slice(0, 8)}…</p> : null}
            {key.rotationOverlapEndsAt ? <p>Overlap ends {key.rotationOverlapEndsAt}</p> : null}
            {canManage && key.status === "active" ? <KeyActions keyId={key.id} /> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
