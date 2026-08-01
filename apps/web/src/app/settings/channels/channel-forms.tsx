"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createChannelAction,
  deleteChannelAction,
  testChannelAction,
} from "@/app/settings/actions";

export function ChannelForms({
  mode,
  channelId,
}: {
  mode: "create" | "manage";
  channelId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  if (mode === "create") {
    return (
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const formData = new FormData(form);
          setError(null);
          startTransition(async () => {
            const result = await createChannelAction(formData);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setSecret(result.signingSecret);
            form.reset();
            router.refresh();
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="channel-name">Name</Label>
          <Input id="channel-name" name="name" required minLength={2} />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="channel-url">Target URL</Label>
          <Input id="channel-url" name="url" type="url" required placeholder="https://…" />
        </div>
        <div className="md:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create channel"}
          </Button>
        </div>
        {error ? <p className="text-sm text-red-700 md:col-span-2">{error}</p> : null}
        {secret ? (
          <div className="md:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="font-medium text-amber-900">Signing secret (copy now):</p>
            <code data-testid="webhook-signing-secret" className="mt-1 block break-all">
              {secret}
            </code>
          </div>
        ) : null}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => {
          if (!channelId) return;
          setTestResult(null);
          startTransition(async () => {
            const result = await testChannelAction(channelId);
            setTestResult(
              result.ok
                ? `Test delivered (HTTP ${result.responseStatus ?? "—"})`
                : `Test failed: ${result.error ?? "unknown"}`,
            );
            router.refresh();
          });
        }}
      >
        Send test webhook
      </Button>
      <Button
        type="button"
        variant="destructive"
        disabled={pending}
        onClick={() => {
          if (!channelId) return;
          startTransition(async () => {
            await deleteChannelAction(channelId);
            router.refresh();
          });
        }}
      >
        Delete
      </Button>
      {testResult ? <p className="w-full text-sm text-ink-600">{testResult}</p> : null}
    </div>
  );
}
