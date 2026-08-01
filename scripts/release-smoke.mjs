#!/usr/bin/env node
/**
 * Post-compose smoke checklist + light HTTP probes against localhost.
 *
 * Defaults match .env.example:
 *   WEB  http://localhost:3000
 *   API  http://localhost:4000
 *
 * Usage (after `pnpm docker:up` or equivalent):
 *   node scripts/release-smoke.mjs
 *
 * License: Apache-2.0
 */

const webUrl = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const apiUrl = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

const checklist = [
  "Compose services healthy (postgres, redis, api, worker, web)",
  "Migrations applied (migrate one-shot succeeded)",
  "Demo seed applied only for local/CI — never in production",
  "Sign in at WEB_URL with a provisioned user",
  "Create or open an automation; mint an API key (copy once; do not screenshot secrets)",
  "POST /api/v1/reports with curl or @automon/node returns 201",
  "Worker advancing health / outbox (delayed→missing path if interval short)",
  "Optional: webhook channel + examples/webhook-receiver",
];

console.log("AutoMon release smoke");
console.log("=====================");
console.log(`WEB_URL=${webUrl}`);
console.log(`API_URL=${apiUrl}`);
console.log("");
console.log("Checklist:");
for (const item of checklist) {
  console.log(` [ ] ${item}`);
}
console.log("");

async function probe(name, url, expectOk = true) {
  const started = Date.now();
  try {
    const res = await fetch(url, { redirect: "manual" });
    const ms = Date.now() - started;
    const ok = expectOk ? res.ok : res.status > 0;
    const line = `${ok ? "OK " : "FAIL"} ${name} → ${res.status} (${ms}ms) ${url}`;
    console.log(line);
    if (ok && name === "API /ready") {
      const body = await res.json().catch(() => null);
      if (body) console.log(`     ${JSON.stringify(body)}`);
    }
    return ok;
  } catch (error) {
    const ms = Date.now() - started;
    console.log(
      `FAIL ${name} → ${error instanceof Error ? error.message : error} (${ms}ms) ${url}`,
    );
    return false;
  }
}

const results = [];
results.push(await probe("API /health", `${apiUrl}/health`));
results.push(await probe("API /ready", `${apiUrl}/ready`));
results.push(await probe("Web /login", `${webUrl}/login`));

const failed = results.filter((r) => !r).length;
console.log("");
if (failed > 0) {
  console.log(`Smoke probes: ${failed} failed. Is the stack up?`);
  process.exit(1);
}
console.log("Smoke probes: all passed.");
console.log("Complete the checklist items above before tagging a release.");
