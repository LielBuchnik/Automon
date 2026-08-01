/**
 * MVP SSRF policy for webhook destinations.
 *
 * Rejected always:
 * - Non-http(s) schemes (file:, ftp:, javascript:, etc.)
 * - Link-local / metadata hosts (169.254.169.254, metadata.google.internal)
 *
 * Production additionally requires HTTPS and rejects private/loopback/link-local
 * destinations unless ALLOW_PRIVATE_WEBHOOK_URLS=true.
 *
 * Limitations: DNS rebinding and redirect-to-private are not fully covered;
 * redirects are disabled on delivery (maxRedirects=0).
 */

const BLOCKED_HOSTS = new Set(["metadata.google.internal", "metadata", "169.254.169.254"]);

function isPrivateOrLoopbackIp(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host === "0.0.0.0") return true;
  if (host.endsWith(".localhost") || host.endsWith(".local")) return true;

  const ipv4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  // Common IPv6 ULA / link-local prefixes
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return true;
  return false;
}

export function assertSafeWebhookUrl(
  rawUrl: string,
  options: {
    nodeEnv: string;
    allowPrivate: boolean;
  },
): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid webhook URL");
  }

  const protocol = url.protocol.toLowerCase();
  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error(`Unsupported webhook URL scheme: ${url.protocol}`);
  }

  const hostname = url.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTS.has(hostname)) {
    throw new Error("Webhook URL host is not allowed");
  }

  const isPrivate = isPrivateOrLoopbackIp(hostname);
  const production = options.nodeEnv === "production";

  if (production) {
    if (protocol !== "https:") {
      throw new Error("Production webhooks require HTTPS");
    }
    if (isPrivate && !options.allowPrivate) {
      throw new Error(
        "Private/loopback webhook destinations are blocked in production. Set ALLOW_PRIVATE_WEBHOOK_URLS=true to override.",
      );
    }
  } else if (protocol === "http:" && !isPrivate && hostname !== "localhost") {
    // Allow HTTP for local/dev receivers; still fine for public HTTP in non-prod for tests.
  }

  return url;
}
