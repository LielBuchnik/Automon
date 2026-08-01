import { AppShell } from "@/components/app-shell";
import { requirePageOrganization } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Server-side Better Auth session + org membership (never cookie-only).
  const session = await requirePageOrganization();
  const apiUrl = process.env.API_URL ?? "http://localhost:4000";

  return (
    <AppShell session={session}>
      <section className="rounded-2xl border border-[var(--border)] bg-white/90 p-8 shadow-sm">
        <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Foundation shell</h1>
        <p className="mt-2 max-w-2xl text-ink-500">
          Phase 1 is online. Authentication, organization memberships, and dependency readiness are
          wired. Automations, ingestion, and monitoring arrive in later phases.
        </p>
        <dl className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-ink-50 p-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
              Organization
            </dt>
            <dd className="mt-1 text-lg font-medium">
              {session.organization?.name ?? "Unassigned"}
            </dd>
          </div>
          <div className="rounded-xl bg-ink-50 p-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Role</dt>
            <dd className="mt-1 text-lg font-medium">{session.organization?.role ?? "none"}</dd>
          </div>
          <div className="rounded-xl bg-ink-50 p-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">API</dt>
            <dd className="mt-1 text-sm font-medium break-all">{apiUrl}</dd>
          </div>
          <div className="rounded-xl bg-accent-soft p-4">
            <dt className="text-xs font-semibold tracking-wide text-accent uppercase">Status</dt>
            <dd className="mt-1 text-lg font-medium text-accent">Authenticated</dd>
          </div>
        </dl>
      </section>
    </AppShell>
  );
}
