# Kubernetes integration

Report from CronJobs or Job pods after work completes.

## Secrets

Create a Secret (or use your secret manager CSI):

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: automon-reporting
type: Opaque
stringData:
  AUTOMON_API_URL: "https://api.example.com"
  AUTOMON_API_KEY: "am_live_replace_me"
```

Mount as env vars on the reporting container. Do not bake keys into images.

## Pattern

- Prefer a small sidecar/init or final step that curls the API, or use `@automon/node` in the job image.
- Set `externalRunId` from downward API metadata (pod name / job uid) for dedupe.
- Ensure egress to the AutoMon API (and that webhook receivers can reach your cluster only if you intentionally allow private URLs — see [Webhooks SSRF](../webhooks.md)).

Example CronJob: [examples/kubernetes/cronjob.yaml](../../examples/kubernetes/cronjob.yaml).

A full Kubernetes operator is **deferred** (`ROADMAP.md`); use CronJob/Job + the report API today.
