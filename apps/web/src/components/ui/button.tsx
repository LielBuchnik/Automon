import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = {
  base: "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60",
  variant: {
    default: "bg-accent text-white hover:bg-teal-800",
    secondary: "bg-ink-100 text-ink-900 hover:bg-ink-100/80",
    outline: "border border-[var(--border)] bg-white hover:bg-ink-50",
    ghost: "hover:bg-ink-50 text-ink-700",
    destructive: "bg-red-600 text-white hover:bg-red-700",
  },
  size: {
    default: "h-10 px-4 py-2",
    sm: "h-8 rounded-md px-3 text-xs",
    lg: "h-11 rounded-lg px-6",
    icon: "h-9 w-9",
  },
} as const;

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof buttonVariants.variant;
  size?: keyof typeof buttonVariants.size;
  href?: string;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "default", size = "default", type = "button", href, disabled, ...props },
    ref,
  ) => {
    const classes = cn(
      buttonVariants.base,
      buttonVariants.variant[variant],
      buttonVariants.size[size],
      disabled && "pointer-events-none opacity-60",
      className,
    );

    if (href) {
      if (disabled) {
        return <span className={classes} aria-disabled="true" {...(props as object)} />;
      }
      return <Link href={href} className={classes} {...(props as object)} />;
    }

    return <button ref={ref} type={type} className={classes} disabled={disabled} {...props} />;
  },
);
Button.displayName = "Button";
