"use server";

import { revalidatePath } from "next/cache";
import {
  createApiKeySchema,
  createAutomationSchema,
  updateAutomationSchema,
} from "@automon/contracts";
import {
  createApiKey,
  createAutomation,
  DomainError,
  setAutomationEnabled,
  updateAutomation,
  type Actor,
} from "@automon/domain";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { requirePageOrganization, type AppSession } from "@/lib/session";

export type ActionResult = { ok: true; slug: string } | { ok: false; error: string };

export type CreateApiKeyActionResult =
  { ok: true; fullKey: string; keyId: string; name: string } | { ok: false; error: string };

function toActor(session: AppSession): Actor {
  const org = session.organization!;
  return {
    userId: session.user.id,
    organizationId: org.id,
    role: org.role,
  };
}

function handleDomainError(error: unknown): ActionResult {
  if (error instanceof DomainError) {
    return { ok: false, error: error.message };
  }
  if (error instanceof Error) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: "Something went wrong" };
}

export async function createAutomationAction(formData: FormData): Promise<ActionResult> {
  const session = await requirePageOrganization();
  const tagsRaw = formData.get("tags");
  const tags =
    typeof tagsRaw === "string" && tagsRaw.trim()
      ? tagsRaw
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : [];

  const parsed = createAutomationSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    description: formData.get("description") ?? "",
    category: formData.get("category"),
    primaryOwnerId: formData.get("primaryOwnerId"),
    teamId: formData.get("teamId") || null,
    tags,
    enabled: formData.get("enabled") === "true",
    environmentId: formData.get("environmentId"),
    monitoringEnabled: formData.get("monitoringEnabled") === "true",
    intervalValue: formData.get("intervalValue"),
    intervalUnit: formData.get("intervalUnit"),
    gracePeriodSeconds: formData.get("gracePeriodSeconds"),
    timezone: formData.get("timezone"),
    monitoringStartsAt: formData.get("monitoringStartsAt") || null,
    maxRuntimeSeconds: formData.get("maxRuntimeSeconds") || null,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid form data";
    return { ok: false, error: message };
  }

  let automation;
  try {
    const { db } = getDb();
    automation = await createAutomation(db, toActor(session), parsed.data);
  } catch (error) {
    return handleDomainError(error);
  }

  revalidatePath("/automations");
  revalidatePath(`/automations/${automation.slug}`);
  return { ok: true, slug: automation.slug };
}

export async function updateAutomationAction(
  slug: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requirePageOrganization();
  const tagsRaw = formData.get("tags");
  const tags =
    typeof tagsRaw === "string" && tagsRaw.trim()
      ? tagsRaw
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : undefined;

  const parsed = updateAutomationSchema.safeParse({
    name: formData.get("name") || undefined,
    slug: formData.get("slug") || undefined,
    description: formData.get("description") ?? undefined,
    category: formData.get("category") || undefined,
    primaryOwnerId: formData.get("primaryOwnerId") || undefined,
    teamId: formData.has("teamId") ? formData.get("teamId") || null : undefined,
    tags,
    enabled: formData.has("enabled") ? formData.get("enabled") === "true" : undefined,
    environmentId: formData.get("environmentId") || undefined,
    monitoringEnabled: formData.has("monitoringEnabled")
      ? formData.get("monitoringEnabled") === "true"
      : undefined,
    intervalValue: formData.get("intervalValue") || undefined,
    intervalUnit: formData.get("intervalUnit") || undefined,
    gracePeriodSeconds: formData.get("gracePeriodSeconds") || undefined,
    timezone: formData.get("timezone") || undefined,
    monitoringStartsAt: formData.has("monitoringStartsAt")
      ? formData.get("monitoringStartsAt") || null
      : undefined,
    maxRuntimeSeconds: formData.has("maxRuntimeSeconds")
      ? formData.get("maxRuntimeSeconds") || null
      : undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid form data";
    return { ok: false, error: message };
  }

  try {
    const { db } = getDb();
    const automation = await updateAutomation(db, toActor(session), slug, parsed.data);
    revalidatePath("/automations");
    revalidatePath(`/automations/${automation.slug}`);
    return { ok: true, slug: automation.slug };
  } catch (error) {
    return handleDomainError(error);
  }
}

export async function setEnabledAction(slug: string, enabled: boolean): Promise<ActionResult> {
  const session = await requirePageOrganization();

  try {
    const { db } = getDb();
    const automation = await setAutomationEnabled(db, toActor(session), slug, enabled);
    revalidatePath("/automations");
    revalidatePath(`/automations/${automation.slug}`);
    return { ok: true, slug: automation.slug };
  } catch (error) {
    return handleDomainError(error);
  }
}

export async function createApiKeyAction(formData: FormData): Promise<CreateApiKeyActionResult> {
  const session = await requirePageOrganization();
  const parsed = createApiKeySchema.safeParse({
    name: formData.get("name"),
    automationSlug: formData.get("automationSlug"),
    environmentId: formData.get("environmentId"),
    expiresAt: formData.get("expiresAt") || null,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid form data" };
  }

  try {
    const { db } = getDb();
    const created = await createApiKey(
      db,
      toActor(session),
      parsed.data,
      getServerEnv().API_KEY_PEPPER,
    );
    revalidatePath(`/automations/${parsed.data.automationSlug}`);
    return {
      ok: true,
      fullKey: created.fullKey,
      keyId: created.keyId,
      name: created.name,
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof Error) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Something went wrong" };
  }
}
