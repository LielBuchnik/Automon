import { assertSafeWebhookUrl } from "./ssrf.js";
import { buildWebhookHeaders, signWebhookPayload } from "./sign.js";
import { isRetryableDeliveryFailure } from "./retry.js";

export type WebhookSendResult = {
  ok: boolean;
  retryable: boolean;
  responseStatus: number | null;
  responseExcerpt: string | null;
  error: string | null;
};

function excerptBody(text: string, max = 500): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

export async function sendSignedWebhook(args: {
  url: string;
  signingSecret: string;
  customHeaders?: Record<string, string>;
  timeoutMs: number;
  eventType: string;
  deliveryId: string;
  rawBody: string;
  nodeEnv: string;
  allowPrivate: boolean;
  fetchImpl?: typeof fetch;
}): Promise<WebhookSendResult> {
  assertSafeWebhookUrl(args.url, {
    nodeEnv: args.nodeEnv,
    allowPrivate: args.allowPrivate,
  });

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signWebhookPayload(args.signingSecret, timestamp, args.rawBody);
  const headers: Record<string, string> = {
    ...buildWebhookHeaders({
      eventType: args.eventType,
      deliveryId: args.deliveryId,
      timestamp,
      signature,
    }),
  };

  for (const [key, value] of Object.entries(args.customHeaders ?? {})) {
    const lower = key.toLowerCase();
    if (lower === "authorization" || lower === "cookie" || lower.startsWith("x-automon-")) {
      continue;
    }
    headers[key] = value;
  }

  const fetchFn = args.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), args.timeoutMs);

  try {
    const response = await fetchFn(args.url, {
      method: "POST",
      headers,
      body: args.rawBody,
      signal: controller.signal,
      redirect: "manual",
    });
    const text = await response.text().catch(() => "");
    const ok = response.status >= 200 && response.status < 300;
    return {
      ok,
      retryable: !ok && isRetryableDeliveryFailure({ responseStatus: response.status }),
      responseStatus: response.status,
      responseExcerpt: excerptBody(text),
      error: ok ? null : `HTTP ${response.status}`,
    };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "AbortError";
    return {
      ok: false,
      retryable: isRetryableDeliveryFailure({ networkError: true, timeout }),
      responseStatus: null,
      responseExcerpt: null,
      error: timeout
        ? "Webhook request timed out"
        : error instanceof Error
          ? error.message
          : "Webhook request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
