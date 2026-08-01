/**
 * Minimal @automon/node reporter.
 *
 * Usage:
 *   export AUTOMON_API_URL=http://localhost:4000
 *   export AUTOMON_API_KEY=am_live_...
 *   node examples/node/report.mjs
 *
 * From the monorepo you can also point Node at the workspace package:
 *   node --experimental-vm-modules …  (or run after `pnpm --filter @automon/node build`)
 *
 * License: Apache-2.0 — never commit real API keys.
 */

import { AutoMon } from "@automon/node";

const apiKey = process.env.AUTOMON_API_KEY;
if (!apiKey) {
  console.error("Set AUTOMON_API_KEY to an am_live_… reporting key");
  process.exit(1);
}

const automon = new AutoMon({
  apiKey,
  baseUrl: process.env.AUTOMON_API_URL ?? process.env.AUTOMON_URL ?? "http://localhost:4000",
});

const externalRunId = process.env.EXTERNAL_RUN_ID ?? `node-example-${new Date().toISOString()}`;

const result = await automon.success({
  message: "example/node/report.mjs completed",
  externalRunId,
  source: { type: "script", jobName: "examples/node/report.mjs" },
  metrics: { example: 1 },
});

console.log(JSON.stringify(result, null, 2));
