import type { ReactNode } from "react";
import Link from "next/link";
import { canManageOrganization } from "@automon/auth";
import { AppShell } from "@/components/app-shell";
import { requirePageOrganization } from "@/lib/session";

const links = [
  ["Organization", "/settings"],
  ["Webhooks", "/settings/channels"],
  ["Alert rules", "/settings/alert-rules"],
  ["Deliveries", "/settings/deliveries"],
  ["API keys", "/settings/api-keys"],
  ["Members", "/settings/members"],
  ["Audit log", "/settings/audit"],
] as const;

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const session = await requirePageOrganization();
  if (!canManageOrganization(session.organization!.role)) {
    return (
      <AppShell session={session}>
        <CardUnauthorized />
      </AppShell>
    );
  }

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Settings</h1>
          <p className="mt-1 text-ink-500">
            Organization administration and notification controls.
          </p>
        </div>
        <nav aria-label="Settings sections" className="flex flex-wrap gap-2">
          {links.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-ink-600 hover:bg-ink-100"
            >
              {label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </AppShell>
  );
}

function CardUnauthorized() {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-white p-10 text-center text-ink-500">
      Admin role required to view organization settings.
    </div>
  );
}
