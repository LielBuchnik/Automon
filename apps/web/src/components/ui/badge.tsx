import { type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const variants = {
  default: "border-transparent bg-accent-soft text-accent",
  secondary: "border-transparent bg-ink-100 text-ink-700",
  outline: "border-[var(--border)] text-ink-700",
  success: "border-transparent bg-emerald-50 text-emerald-800",
  warning: "border-transparent bg-amber-50 text-amber-800",
  danger: "border-transparent bg-red-50 text-red-800",
  muted: "border-transparent bg-ink-50 text-ink-500",
} as const;

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: keyof typeof variants;
};

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
