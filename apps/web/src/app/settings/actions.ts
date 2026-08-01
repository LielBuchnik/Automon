"use server";

import { revalidatePath } from "next/cache";
import {
  addMemberSchema,
  createAlertRuleSchema,
  createWebhookChannelSchema,
  rotateApiKeySchema,
  updateMemberRoleSchema,
  updateOrganizationSettingsSchema,
} from "@automon/contracts";
import {
  DomainError,
  addMemberByEmail,
  createAlertRule,
  createWebhookChannel,
  deleteWebhookChannel,
  removeMember,
  retryNotificationDelivery,
  revokeApiKey,
  rotateApiKey,
  testWebhookChannel,
  updateAlertRule,
  updateMemberRole,
  updateOrganizationSettings,
} from "@automon/domain";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { requirePageOrganization } from "@/lib/session";

function actorFrom(session: Awaited<ReturnType<typeof requirePageOrganization>>) {
  return {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
}

function webhookEnv() {
  const env = getServerEnv();
  return {
    encryptionKey: env.NOTIFICATION_ENCRYPTION_KEY,
    nodeEnv: env.NODE_ENV,
    allowPrivate: env.ALLOW_PRIVATE_WEBHOOK_URLS,
    defaultTimeoutMs: env.WEBHOOK_DEFAULT_TIMEOUT_MS,
  };
}

export async function createChannelAction(formData: FormData) {
  const session = await requirePageOrganization();
  const parsed = createWebhookChannelSchema.safeParse({
    name: formData.get("name"),
    url: formData.get("url"),
    signingSecret: formData.get("signingSecret") || undefined,
    enabled: formData.get("enabled") !== "false",
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid" };
  }
  try {
    const { db } = getDb();
    const result = await createWebhookChannel(db, actorFrom(session), parsed.data, webhookEnv());
    revalidatePath("/settings/channels");
    return {
      ok: true as const,
      signingSecret: result.signingSecret,
      channelId: result.channel.id,
    };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof DomainError ? error.message : "Failed to create channel",
    };
  }
}

export async function testChannelAction(channelId: string) {
  const session = await requirePageOrganization();
  try {
    const { db } = getDb();
    const result = await testWebhookChannel(db, actorFrom(session), channelId, {
      ...webhookEnv(),
      organizationName: session.organization!.name,
    });
    revalidatePath("/settings/channels");
    revalidatePath("/settings/deliveries");
    return { ok: result.ok, error: result.error, responseStatus: result.responseStatus };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof DomainError ? error.message : "Test failed",
      responseStatus: null,
    };
  }
}

export async function deleteChannelAction(channelId: string) {
  const session = await requirePageOrganization();
  const { db } = getDb();
  await deleteWebhookChannel(db, actorFrom(session), channelId);
  revalidatePath("/settings/channels");
}

export async function createRuleAction(formData: FormData) {
  const session = await requirePageOrganization();
  const eventTypes = formData.getAll("eventTypes").map(String);
  const parsed = createAlertRuleSchema.safeParse({
    name: formData.get("name"),
    channelId: formData.get("channelId"),
    eventTypes,
    cooldownSeconds: formData.get("cooldownSeconds") || 3600,
    sendRecovery: formData.get("sendRecovery") === "true",
    enabled: true,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid alert rule");
  }
  const { db } = getDb();
  await createAlertRule(db, actorFrom(session), parsed.data);
  revalidatePath("/settings/alert-rules");
}

export async function disableRuleAction(ruleId: string) {
  const session = await requirePageOrganization();
  const { db } = getDb();
  await updateAlertRule(db, actorFrom(session), ruleId, { enabled: false });
  revalidatePath("/settings/alert-rules");
}

export async function rotateKeyAction(keyId: string, formData: FormData) {
  const session = await requirePageOrganization();
  const parsed = rotateApiKeySchema.safeParse({ overlap: formData.get("overlap") ?? "1h" });
  if (!parsed.success) return { ok: false as const, error: "Invalid overlap" };
  try {
    const { db } = getDb();
    const env = getServerEnv();
    const result = await rotateApiKey(
      db,
      actorFrom(session),
      keyId,
      parsed.data,
      env.API_KEY_PEPPER,
    );
    // Do not revalidate here — remounting would clear the one-time full key UI.
    return { ok: true as const, fullKey: result.fullKey, overlapEndsAt: result.overlapEndsAt };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof DomainError ? error.message : "Rotation failed",
    };
  }
}

export async function revokeKeyAction(keyId: string) {
  const session = await requirePageOrganization();
  const { db } = getDb();
  await revokeApiKey(db, actorFrom(session), keyId);
  revalidatePath("/settings/api-keys");
}

export async function updateSettingsAction(formData: FormData) {
  const session = await requirePageOrganization();
  const parsed = updateOrganizationSettingsSchema.safeParse({
    name: formData.get("name") || undefined,
    timezone: formData.get("timezone") || undefined,
    runRetentionDays: formData.get("runRetentionDays") || undefined,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid settings");
  }
  const { db } = getDb();
  await updateOrganizationSettings(db, actorFrom(session), parsed.data);
  revalidatePath("/settings");
}

export async function addMemberAction(formData: FormData) {
  const session = await requirePageOrganization();
  const parsed = addMemberSchema.safeParse({
    email: formData.get("email"),
    role: formData.get("role") ?? "member",
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid member");
  }
  const { db } = getDb();
  await addMemberByEmail(db, actorFrom(session), parsed.data);
  revalidatePath("/settings/members");
}

export async function changeRoleAction(membershipId: string, formData: FormData) {
  const session = await requirePageOrganization();
  const parsed = updateMemberRoleSchema.safeParse({ role: formData.get("role") });
  if (!parsed.success) return;
  const { db } = getDb();
  await updateMemberRole(db, actorFrom(session), membershipId, parsed.data.role);
  revalidatePath("/settings/members");
}

export async function removeMemberAction(membershipId: string) {
  const session = await requirePageOrganization();
  const { db } = getDb();
  await removeMember(db, actorFrom(session), membershipId);
  revalidatePath("/settings/members");
}

export async function retryDeliveryAction(deliveryId: string) {
  const session = await requirePageOrganization();
  const { db } = getDb();
  await retryNotificationDelivery(db, actorFrom(session), deliveryId, webhookEnv());
  revalidatePath("/settings/deliveries");
}
