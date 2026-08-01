#!/usr/bin/env bash
# Wrap a command, then report success/failure to AutoMon.
# Usage:
#   export AUTOMON_API_URL=http://localhost:4000
#   export AUTOMON_API_KEY=am_live_...
#   ./examples/cron/report.sh -- ./my-job.sh
#
# License: Apache-2.0 — never commit real API keys.

set -euo pipefail

if [[ "${1:-}" == "--" ]]; then
  shift
fi

if [[ $# -lt 1 ]]; then
  echo "usage: $0 -- <command> [args...]" >&2
  exit 2
fi

: "${AUTOMON_API_URL:?Set AUTOMON_API_URL (e.g. http://localhost:4000)}"
: "${AUTOMON_API_KEY:?Set AUTOMON_API_KEY}"

STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
EXTERNAL_RUN_ID="${EXTERNAL_RUN_ID:-cron-$(date -u +"%Y%m%dT%H%M%SZ")}"
STATUS="success"
MESSAGE="Cron job completed"
EXIT_CODE=0

set +e
"$@"
EXIT_CODE=$?
set -e

FINISHED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

if [[ "$EXIT_CODE" -ne 0 ]]; then
  STATUS="failure"
  MESSAGE="Cron job failed with exit code ${EXIT_CODE}"
fi

PAYLOAD=$(cat <<EOF
{
  "status": "${STATUS}",
  "message": "${MESSAGE}",
  "externalRunId": "${EXTERNAL_RUN_ID}",
  "startedAt": "${STARTED_AT}",
  "finishedAt": "${FINISHED_AT}",
  "source": { "type": "cron", "jobName": "${CRON_JOB_NAME:-examples/cron/report.sh}" }
}
EOF
)

curl -sS -X POST "${AUTOMON_API_URL}/api/v1/reports" \
  -H "Authorization: Bearer ${AUTOMON_API_KEY}" \
  -H "Content-Type: application/json" \
  -d "${PAYLOAD}"

exit "${EXIT_CODE}"
