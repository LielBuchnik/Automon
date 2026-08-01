"use client";

import { useTransition } from "react";
import { setEnabledAction } from "@/app/automations/actions";
import { Button } from "@/components/ui/button";

export function EnableToggle({
  slug,
  enabled,
  canEdit,
}: {
  slug: string;
  enabled: boolean;
  canEdit: boolean;
}) {
  const [pending, startTransition] = useTransition();

  if (!canEdit) {
    return (
      <span className="text-sm text-ink-500">{enabled ? "Enabled" : "Disabled"} (read-only)</span>
    );
  }

  function toggle() {
    startTransition(async () => {
      await setEnabledAction(slug, !enabled);
    });
  }

  return (
    <Button variant={enabled ? "outline" : "default"} disabled={pending} onClick={toggle}>
      {pending ? "Updating…" : enabled ? "Disable automation" : "Enable automation"}
    </Button>
  );
}
