"use client";

import { formatRelativeTime } from "@automon/domain/ops";

export function RelativeTime({
  value,
  prefix,
  now,
}: {
  value: string | Date | null | undefined;
  prefix?: string;
  now?: Date;
}) {
  if (!value) {
    return <span className="text-ink-500">—</span>;
  }
  const date = typeof value === "string" ? new Date(value) : value;
  const label = formatRelativeTime(date, now ?? new Date());
  const absolute = date.toISOString();
  return (
    <time
      dateTime={absolute}
      title={absolute}
      aria-label={`${prefix ? `${prefix} ` : ""}${absolute}`}
    >
      {prefix ? `${prefix} ` : ""}
      {label}
    </time>
  );
}
