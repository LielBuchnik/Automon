# Node.js integration

Use the official SDK **`@automon/node`** (`packages/sdk-node` in this monorepo).

## Install

```bash
npm install @automon/node
# or
pnpm add @automon/node
```

Requires **Node.js 22+** (native `fetch`). Zero runtime dependencies.

## Quick start

```js
import { AutoMon } from "@automon/node";

const automon = new AutoMon({
  apiKey: process.env.AUTOMON_API_KEY,
  baseUrl: process.env.AUTOMON_API_URL, // default http://localhost:4000
});

await automon.success({
  message: "Nightly sync completed",
  externalRunId: process.env.EXTERNAL_RUN_ID ?? "sync-1",
  metrics: { rowsSynced: 1200 },
});
```

Helpers: `automon.report()`, `success()`, `warning()`, `failure()`, and `run()` (wrap a callback and report outcome). If `idempotencyKey` is omitted, the SDK generates a UUID so HTTP retries are safe.

Auth header: `Authorization: Bearer <apiKey>` → `POST /api/v1/reports`.

## Further reading

- Package README: `packages/sdk-node/README.md`
- Runnable sample: [examples/node/report.mjs](../../examples/node/report.mjs)
- HTTP contract: [API — Reports](../api/reports.md)
