"use client";

import { Button } from "@/components/ui/button";

export function LastUpdated({
  updatedAt,
  onRefresh,
  isFetching,
}: {
  updatedAt: Date | null;
  onRefresh: () => void;
  isFetching?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-ink-500">
      <span>
        Last updated{" "}
        {updatedAt ? (
          <time dateTime={updatedAt.toISOString()} title={updatedAt.toISOString()}>
            {updatedAt.toLocaleString()}
          </time>
        ) : (
          "—"
        )}
        {isFetching ? " · refreshing…" : null}
      </span>
      <Button type="button" variant="outline" onClick={onRefresh} aria-label="Refresh data">
        Refresh
      </Button>
    </div>
  );
}
