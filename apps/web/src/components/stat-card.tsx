import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  icon,
  count,
  href,
  tone = "default",
}: {
  label: string;
  icon: string;
  count: number;
  href?: string;
  tone?: "default" | "success" | "warning" | "danger" | "muted";
}) {
  const toneClass = {
    default: "border-[var(--border)]",
    success: "border-emerald-200 bg-emerald-50/60",
    warning: "border-amber-200 bg-amber-50/60",
    danger: "border-red-200 bg-red-50/60",
    muted: "border-[var(--border)] bg-ink-50/50",
  }[tone];

  const content = (
    <Card className={cn("transition hover:shadow-sm", toneClass)}>
      <CardContent className="flex items-center justify-between gap-3 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-ink-950" aria-label={`${label}: ${count}`}>
            {count}
          </p>
        </div>
        <span className="text-2xl" aria-hidden="true">
          {icon}
        </span>
      </CardContent>
    </Card>
  );

  if (!href) return content;
  return (
    <Link
      href={href}
      className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {content}
    </Link>
  );
}
