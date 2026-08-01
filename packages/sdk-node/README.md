# `@automon/node`

Official Node.js SDK for reporting automation results to AutoMon.

## Install

```bash
pnpm add @automon/node
# or: npm install @automon/node
```

## Usage

```ts
import { AutoMon } from "@automon/node";

const automon = new AutoMon({
  apiKey: process.env.AUTOMON_API_KEY!,
  baseUrl: process.env.AUTOMON_URL, // e.g. http://localhost:4000
});

await automon.report({
  status: "success",
  message: "Validation passed",
  externalRunId: "job-123",
  metrics: { checked: 1000, failed: 0 },
});

await automon.success({ message: "ok", externalRunId: "job-124" });
await automon.warning({ message: "partial", severity: "medium" });
await automon.failure({ message: "failed", severity: "high" });
```

### `run()` helper

```ts
await automon.run({ externalRunId: "job-125" }, async () => {
  return await performValidation();
});
```

If the work throws, AutoMon reports failure and rethrows the original error.
If reporting itself fails after a successful run, the application result is still returned.

## Options

| Option        | Default                 | Notes                                        |
| ------------- | ----------------------- | -------------------------------------------- |
| `apiKey`      | required                | Never logged by the SDK                      |
| `baseUrl`     | `http://localhost:4000` | No trailing slash required                   |
| `timeoutMs`   | `30000`                 | Per-attempt timeout                          |
| `maxAttempts` | `3`                     | Retries network/`408`/`425`/`429`/`5xx` only |

## License

Apache-2.0
