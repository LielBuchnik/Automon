# Monitoring engine

The worker periodically evaluates automation environments and advances health when reports stop arriving on schedule.

## Cadence

| Setting                 | Default       | Role                                        |
| ----------------------- | ------------- | ------------------------------------------- |
| `EVALUATOR_INTERVAL_MS` | `60000`       | How often the worker runs an evaluate batch |
| `EVALUATOR_BATCH_SIZE`  | `100` (1–500) | Environments claimed per tick               |

Evaluation uses a testable clock (`now`) so development helpers can advance time without waiting (gated by `ENABLE_TEST_CLOCK_ENDPOINTS`; disabled in production).

## Interval and grace

Each automation environment stores:

- `intervalSeconds` — expected gap between effective reports (validated **60 seconds–30 days**)
- `gracePeriodSeconds` — extra wait after the due time before **missing** (0–7 days at the contract layer)

After an effective report at `receivedAt` (or `finishedAt` when that is the effective timestamp):

```text
nextExpectedAt = receivedAt + intervalSeconds
missingAt      = nextExpectedAt + gracePeriodSeconds
```

## Health transitions (evaluator)

Pure decision logic: `decideHealthTransition` in `@automon/domain`.

| Condition                                          | Action                                                          |
| -------------------------------------------------- | --------------------------------------------------------------- |
| Monitoring disabled / health `disabled`            | No delayed/missing evaluation                                   |
| Inside a maintenance window / health `maintenance` | No delayed/missing evaluation                                   |
| No first report yet, `monitoringStartsAt` due      | Seed `nextExpectedAt` / `missingAt`, then re-decide             |
| `now >= missingAt`                                 | Transition to **missing** (open/reuse missing incident, outbox) |
| `now >= nextExpectedAt` (and not yet missing)      | Transition to **delayed**                                       |

Typical path after a healthy cadence: **healthy → delayed → missing**, then recovery on the next effective report (via ingest, not the evaluator).

## Recovery as an event

When an effective report arrives while health is **missing**, ingest emits recovery-style outbox events (not only a health change):

| Report status | Outbox event                   |
| ------------- | ------------------------------ |
| `success`     | `reporting.recovered`          |
| `warning`     | `reporting.resumed`            |
| `failure`     | `reporting.resumed_but_failed` |

Webhook consumers see these under the Phase 6 contract — see [Webhooks](../webhooks.md).

## Deferred: stuck runs and cron

Schema and health enum include `stuck` and schedule type `cron`, and automations may store `maxRuntimeSeconds`, but **stuck-run detection and calendar/cron schedules are not implemented** in 0.1.x. They are listed as deferred in `ROADMAP.md`. Shipping schedule mode is **interval + grace** only.

## Related

- [Report ingestion](./report-ingestion.md) — how reports update deadlines and health
- [Outbox and delivery](./outbox-and-delivery.md)
