# Outbox and delivery

AutoMon uses a transactional outbox so domain writes and “notify someone” stay consistent under failures.

## At-least-once publish

1. Domain transactions insert into `outbox_events` with an org-scoped `idempotency_key`.
2. Worker `dispatchOutboxBatch` claims unpublished rows (`FOR UPDATE SKIP LOCKED`), enqueues BullMQ jobs, then sets `published_at`.
3. Defaults: `OUTBOX_POLL_INTERVAL_MS=5000`, `OUTBOX_BATCH_SIZE=50`.

If a process crashes after enqueue but before marking published, a row may be delivered more than once. Downstream matching uses stable idempotency keys.

## Alert matching

Webhook deliveries are created only when an **enabled alert rule** matches an **enabled channel** for a supported webhook event type.

- Supported types are listed in [Webhooks](../webhooks.md).
- `run.received` alone does **not** produce an external webhook delivery.
- Recovery/resolution notifications respect the rule’s `send_recovery` flag (default true).

Logical delivery idempotency key:

```text
alert:<alertRuleId>:event:<outboxEventId>
```

## Cooldown

Per alert rule (default **3600** seconds):

- Open / failure / warning: deliver once per cooldown window for the same rule + unresolved incident context.
- Recovery / resolution: deliver once when `send_recovery` is enabled (separate from open cooldown).
- Repeat reminders (`repeat_interval_seconds`) are schema-ready but deferred.

Idempotency for the same outbox event wins over cooldown (duplicate claim does not create a second delivery).

## Retries

| Retryable                                                     | Not auto-retried     |
| ------------------------------------------------------------- | -------------------- |
| Network failure, timeout, HTTP `408`, `425`, `429`, `500–599` | Most other `400–499` |

- Max attempts: **8** (`MAX_DELIVERY_ATTEMPTS`)
- Backoff steps: **30s → 2m → 10m → 30m → 2h** (capped)

Each attempt records status, a bounded response excerpt, and last error. Sensitive response headers are not stored.

## Signing and SSRF

Outbound webhooks are HMAC-signed and subject to SSRF checks. Full contract, headers, encryption-at-rest, and URL policy: [Webhooks](../webhooks.md).

Channel config (URL, signing secret, optional headers/timeout) is encrypted with `NOTIFICATION_ENCRYPTION_KEY` (AES-256-GCM). Default timeout: `WEBHOOK_DEFAULT_TIMEOUT_MS` (10000).
