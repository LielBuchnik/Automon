"use server";

import { revalidatePath } from "next/cache";
import { DomainError, acknowledgeIncident } from "@automon/domain";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";

export async function acknowledgeIncidentAction(incidentId: string) {
  const session = await requirePageOrganization();
  try {
    const { db } = getDb();
    await acknowledgeIncident(
      db,
      {
        userId: session.user.id,
        organizationId: session.organization!.id,
        role: session.organization!.role,
      },
      incidentId,
    );
    revalidatePath("/incidents");
    revalidatePath(`/incidents/${incidentId}`);
    return { ok: true as const };
  } catch (error) {
    if (error instanceof DomainError) {
      return { ok: false as const, error: error.message };
    }
    return { ok: false as const, error: "Unable to acknowledge incident" };
  }
}
