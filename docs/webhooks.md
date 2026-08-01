# AutoMon webhooks (Phase 6)

## Event contract

Webhook payloads use version `1`. Example:

```json
{
  "version": 1,
  "eventId": "uuid",
  "eventType": "incident.opened",
  "occurredAt": "2026-08-01T12:00:00Z",
  "organization": { "id": "uuid", "name": "Example" },
  "automation": { "id": "uuid", "name": "Daily validation", "slug": "daily-validation" },
  "environment": { "id": "uuid", "name": "Production", "slug": "production" },
  "health": { "current": "missing", "previous": "delayed" },
  "incident": {
    "id": "uuid",
    "type": "missing",
    "status": "open",
    "openedAt": "2026-08-01T12:00:00Z"
  },
  "run": null,
  "metadata": {}
}
```

Supported event types:

- `run.warning`
- `run.failure`
- `incident.opened`
- `incident.acknowledged`
- `incident.resolved`
- `reporting.recovered`
- `reporting.resumed`
- `reporting.resumed_but_failed`
- `channel.test` (admin test action only)

Full report payloads are not included by default.

## Signing

Headers:

- `X-AutoMon-Event`
- `X-AutoMon-Delivery`
- `X-AutoMon-Timestamp`
- `X-AutoMon-Signature`

Signature:

```text
HMAC-SHA256(secret, timestamp + "." + rawRequestBody)
→ v1=<hex digest>
```

The signing secret is shown once at channel create/test setup time and is never returned again.

### Node.js verification example

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify({ secret, timestamp, rawBody, signatureHeader }) {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expected = Buffer.from(`v1=${digest}`);
  const provided = Buffer.from(signatureHeader.trim());
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
```

### Sample receiver (curl)

```bash
# Terminal A: capture a signed delivery
npx --yes http-echo-server 9090

# Terminal B: create a channel pointing at http://localhost:9090/hook (dev/test)
# then click “Send test webhook” in Settings → Webhooks.
```

Reject deliveries when:

- signature verification fails
- timestamp is outside your accepted skew window (recommend ±5 minutes)

## Encryption at rest

Channel configuration (URL + signing secret + optional headers/timeout) is encrypted with
`NOTIFICATION_ENCRYPTION_KEY` using AES-256-GCM and a versioned envelope:

```text
v1:<iv_b64>:<ciphertext_b64>:<tag_b64>
```

Key material must be 32 bytes (64 hex characters or base64). Production rejects unsafe defaults.
Future key rotation can introduce `v2:` envelopes while still decrypting `v1:`.

## SSRF policy

Rejected always:

- non-http(s) schemes (`file:`, `ftp:`, `javascript:`, …)
- link-local / cloud metadata hosts (`169.254.169.254`, `metadata.google.internal`)

Production additionally:

- requires HTTPS
- rejects loopback/private destinations unless `ALLOW_PRIVATE_WEBHOOK_URLS=true`

Development/test may use `http://localhost` / private IPs for local receivers.

Known MVP limitations:

- DNS rebinding is not fully mitigated
- redirects are disabled (`redirect: "manual"`, effectively max redirects = 0)

## Alert matching and cooldown

Deliveries are created only when an enabled alert rule matches an enabled channel for a
supported webhook event type. `run.received` never produces a delivery by itself.

Logical idempotency key:

```text
alert:<alertRuleId>:event:<outboxEventId>
```

Cooldown policy:

- suppresses repeated external notifications for the same rule + unresolved incident
- open/failure/warning: deliver once per cooldown window
- recovery/resolution: deliver once when `send_recovery` is enabled
- repeat reminders are schema-ready (`repeat_interval_seconds`) but deferred

## Delivery retries

Retryable: network failure, timeout, `408`, `425`, `429`, `500–599`.

Not retried automatically: most other `400–499` responses.

Each attempt records status, bounded response excerpt, and last error. Sensitive response
headers are not stored.
