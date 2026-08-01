"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { revokeKeyAction, rotateKeyAction } from "@/app/settings/actions";

export function KeyActions({ keyId }: { keyId: string }) {
  const [pending, startTransition] = useTransition();
  const [fullKey, setFullKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          setError(null);
          startTransition(async () => {
            const result = await rotateKeyAction(keyId, formData);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setFullKey(result.fullKey);
          });
        }}
      >
        <Select name="overlap" defaultValue="1h" aria-label="Overlap duration">
          <option value="none">No overlap</option>
          <option value="15m">15 minutes</option>
          <option value="1h">1 hour</option>
          <option value="24h">24 hours</option>
        </Select>
        <Button type="submit" disabled={pending}>
          Rotate
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={() => {
            if (!confirm("Revoke this API key immediately?")) return;
            startTransition(async () => {
              await revokeKeyAction(keyId);
            });
          }}
        >
          Revoke
        </Button>
      </form>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {fullKey ? (
        <code
          data-testid="rotated-api-key"
          className="block break-all rounded bg-amber-50 p-2 text-xs"
        >
          {fullKey}
        </code>
      ) : null}
    </div>
  );
}
