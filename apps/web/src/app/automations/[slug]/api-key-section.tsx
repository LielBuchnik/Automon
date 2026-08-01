"use client";

import { useMemo, useState, useTransition } from "react";
import { createApiKeyAction } from "@/app/automations/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ApiKeySection({
  automationSlug,
  environmentId,
  environmentName,
  apiUrl,
  existingKeys,
}: {
  automationSlug: string;
  environmentId: string;
  environmentName: string;
  apiUrl: string;
  existingKeys: {
    id: string;
    keyId: string;
    name: string;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    lastUsedAt: string | null;
  }[];
}) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("Reporting key");
  const [error, setError] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const curlExample = useMemo(
    () =>
      `curl -X POST ${apiUrl}/api/v1/reports \\
  -H "Authorization: Bearer $AUTOMON_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "externalRunId": "manual-001",
    "status": "success",
    "message": "Validation completed",
    "metrics": {
      "checked": 1000,
      "failed": 0
    }
  }'`,
    [apiUrl],
  );

  function onCreate() {
    setError(null);
    const formData = new FormData();
    formData.set("name", name.trim());
    formData.set("automationSlug", automationSlug);
    formData.set("environmentId", environmentId);

    startTransition(async () => {
      const result = await createApiKeyAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRevealedKey(result.fullKey);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reporting API key</CardTitle>
        <CardDescription>
          Admin-only. Keys are scoped to {environmentName}. The full token is shown once.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {revealedKey ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-900">
              Copy this key now. It will not be shown again.
            </p>
            <code
              data-testid="revealed-api-key"
              className="block break-all rounded-lg bg-white p-3 text-xs text-ink-900"
            >
              {revealedKey}
            </code>
            <Button type="button" variant="outline" onClick={() => setRevealedKey(null)}>
              I saved the key
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="api-key-name">Key name</Label>
              <Input
                id="api-key-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <Button type="button" disabled={pending || name.trim().length < 2} onClick={onCreate}>
              {pending ? "Generating…" : "Generate API key"}
            </Button>
          </div>
        )}

        {error ? <p className="text-sm text-red-700">{error}</p> : null}

        {existingKeys.length > 0 ? (
          <ul className="space-y-2 text-sm text-ink-600">
            {existingKeys.map((key) => (
              <li
                key={key.id}
                className="flex flex-col gap-1 border-t border-[var(--border)] pt-2 sm:flex-row sm:justify-between"
              >
                <span>
                  {key.name} · <code className="text-xs">{key.keyId.slice(0, 8)}…</code>
                  {key.revokedAt ? " · revoked" : ""}
                </span>
                <span className="text-xs text-ink-500">
                  Created {new Date(key.createdAt).toLocaleString()}
                  {key.lastUsedAt
                    ? ` · Last used ${new Date(key.lastUsedAt).toLocaleString()}`
                    : " · Never used"}
                  {key.expiresAt
                    ? ` · Expires ${new Date(key.expiresAt).toLocaleString()}`
                    : " · No expiration"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-2">
          <Label>Integration example</Label>
          <pre className="overflow-x-auto rounded-lg bg-ink-50 p-3 text-xs text-ink-800 whitespace-pre-wrap">
            {curlExample}
          </pre>
        </div>
      </CardContent>
    </Card>
  );
}
