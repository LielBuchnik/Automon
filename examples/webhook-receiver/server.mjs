/**
 * Minimal signed webhook receiver for local AutoMon development.
 *
 * Usage:
 *   export AUTOMON_WEBHOOK_SECRET=whsec_replace_me   # shown once when creating the channel
 *   node examples/webhook-receiver/server.mjs
 *
 * Point a webhook channel at http://localhost:9090/hook
 * (set ALLOW_PRIVATE_WEBHOOK_URLS=true if testing against a production-like NODE_ENV).
 *
 * License: Apache-2.0 — never commit real signing secrets.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 9090);
const SECRET = process.env.AUTOMON_WEBHOOK_SECRET;
/** Accepted skew for Unix-second timestamps (default ±5 minutes). */
const MAX_SKEW_SEC = Number(process.env.AUTOMON_WEBHOOK_MAX_SKEW_SEC ?? 5 * 60);

if (!SECRET) {
  console.error("Set AUTOMON_WEBHOOK_SECRET to the channel signing secret");
  process.exit(1);
}

function verify({ secret, timestamp, rawBody, signatureHeader }) {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expected = Buffer.from(`v1=${digest}`);
  const provided = Buffer.from(String(signatureHeader ?? "").trim());
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method !== "POST" || req.url !== "/hook") {
    res.writeHead(404).end();
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks).toString("utf8");

  const eventType = req.headers["x-automon-event"];
  const deliveryId = req.headers["x-automon-delivery"];
  const timestamp = req.headers["x-automon-timestamp"];
  const signature = req.headers["x-automon-signature"];

  const tsSec = Number(timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > MAX_SKEW_SEC) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "timestamp skew" }));
    return;
  }

  if (
    !verify({ secret: SECRET, timestamp: String(timestamp), rawBody, signatureHeader: signature })
  ) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "invalid signature" }));
    return;
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "invalid json" }));
    return;
  }

  console.log(
    JSON.stringify({
      deliveryId,
      eventType,
      eventId: payload.eventId,
      automation: payload.automation?.slug,
      health: payload.health,
    }),
  );

  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ received: true }));
});

server.listen(PORT, () => {
  console.log(`AutoMon webhook receiver listening on http://localhost:${PORT}/hook`);
});
