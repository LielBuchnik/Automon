import { redirect } from "next/navigation";
import { canCreateAutomation } from "@automon/auth";
import { listEligibleOwners, listEnvironments, listTags, listTeams } from "@automon/domain";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { CreateAutomationForm } from "./create-form";

export const dynamic = "force-dynamic";

export default async function NewAutomationPage() {
  const session = await requirePageOrganization();

  if (!canCreateAutomation(session.organization!.role)) {
    redirect("/automations");
  }

  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };

  const { db } = getDb();
  const [environments, teams, owners, existingTags] = await Promise.all([
    listEnvironments(db, actor),
    listTeams(db, actor),
    listEligibleOwners(db, actor),
    listTags(db, actor),
  ]);

  if (environments.length === 0) {
    return (
      <AppShell session={session}>
        <div className="rounded-2xl border border-[var(--border)] bg-white/90 p-8 text-center">
          <h1 className="text-2xl font-semibold text-ink-950">No environments available</h1>
          <p className="mt-2 text-ink-500">Create an environment before adding automations.</p>
          <Button className="mt-6" href="/automations" variant="outline">
            Back to automations
          </Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell session={session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-950">Create automation</h1>
          <p className="mt-1 text-ink-500">
            Define what to monitor, where it runs, and how often it should report.
          </p>
        </div>
        <CreateAutomationForm
          options={{
            environments,
            teams,
            owners,
            existingTags,
            defaultOwnerId: session.user.id,
            defaultTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }}
        />
      </div>
    </AppShell>
  );
}
