import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type HealthState =
  | "unknown"
  | "healthy"
  | "warning"
  | "failing"
  | "running"
  | "delayed"
  | "missing"
  | "stuck"
  | "maintenance"
  | "disabled";

const healthConfig: Record<
  HealthState,
  {
    label: string;
    icon: string;
    variant: "default" | "secondary" | "success" | "warning" | "danger" | "muted";
  }
> = {
  unknown: { label: "Unknown", icon: "?", variant: "muted" },
  healthy: { label: "Healthy", icon: "✓", variant: "success" },
  warning: { label: "Warning", icon: "!", variant: "warning" },
  failing: { label: "Failing", icon: "✕", variant: "danger" },
  running: { label: "Running", icon: "▶", variant: "default" },
  delayed: { label: "Delayed", icon: "⏱", variant: "warning" },
  missing: { label: "Missing", icon: "○", variant: "danger" },
  stuck: { label: "Stuck", icon: "⏸", variant: "warning" },
  maintenance: { label: "Maintenance", icon: "⚙", variant: "secondary" },
  disabled: { label: "Disabled", icon: "—", variant: "muted" },
};

export function HealthBadge({
  health,
  className,
}: {
  health: string;
  waitingForFirstReport?: boolean;
  className?: string;
}) {
  const config = healthConfig[health as HealthState] ?? healthConfig.unknown;

  return (
    <Badge variant={config.variant} className={cn("gap-1.5", className)}>
      <span aria-hidden="true">{config.icon}</span>
      <span>{config.label}</span>
    </Badge>
  );
}
