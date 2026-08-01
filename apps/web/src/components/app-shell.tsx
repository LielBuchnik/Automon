import type { AppSession } from "@/lib/session";
import { NavLinks } from "./nav-links";
import { SignOutButton } from "./sign-out-button";

export function AppShell({
  session,
  children,
}: {
  session: AppSession;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--border)] bg-white/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
            <div>
              <p className="text-xs font-semibold tracking-[0.22em] text-accent uppercase">
                AutoMon
              </p>
              <p className="text-sm text-ink-500">
                {session.organization
                  ? `${session.organization.name} · ${session.organization.role}`
                  : "No organization membership"}
              </p>
            </div>
            <NavLinks />
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="font-medium text-ink-900">{session.user.name}</p>
              <p className="text-ink-500">{session.user.email}</p>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-6 py-10">{children}</main>
    </div>
  );
}
