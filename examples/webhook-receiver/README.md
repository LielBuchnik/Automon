# Webhook receiver example

Minimal Node.js HTTP server that verifies AutoMon signed webhook deliveries.

## Run

```bash
export AUTOMON_WEBHOOK_SECRET="whsec_replace_me"   # shown once when creating the channel
node examples/webhook-receiver/server.mjs
```

Listens on `http://localhost:9090/hook` (override with `PORT`).

## Wire up in AutoMon (local)

1. Start this receiver.
2. Sign in to the dashboard → **Settings → Webhooks**.
3. Create a channel pointing at `http://localhost:9090/hook`.
4. For production-like configs that block private URLs, set `ALLOW_PRIVATE_WEBHOOK_URLS=true` in the worker/API env (local/dev only when needed).
5. Use **Send test webhook** or trigger a real incident/run event.

## Verification

Headers:

- `X-AutoMon-Event`
- `X-AutoMon-Delivery`
- `X-AutoMon-Timestamp` (Unix seconds)
- `X-AutoMon-Signature` (`v1=<hex>`)

Signature material: `HMAC-SHA256(secret, timestamp + "." + rawBody)`.

Reject on failed signature or timestamp skew (default ±300 seconds).

Full contract: [docs/webhooks.md](../../docs/webhooks.md).

License: Apache-2.0. Never commit real signing secrets.
