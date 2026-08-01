"use client";

import { useState, useTransition } from "react";
import { acknowledgeIncidentAction } from "@/app/incidents/actions";
import { Button } from "@/components/ui/button";

export function AcknowledgeButton({ incidentId }: { incidentId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <Button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await acknowledgeIncidentAction(incidentId);
            if (!result.ok) setError(result.error);
          });
        }}
      >
        {pending ? "Acknowledging…" : "Acknowledge"}
      </Button>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
