# API errors

## DomainError responses

Domain failures from `@automon/domain` map to HTTP status codes via `DomainError`. Fastify handlers typically respond with:

```json
{ "error": "<message>" }
```

| Status | Helper / meaning                                                       |
| ------ | ---------------------------------------------------------------------- |
| `400`  | `badRequest` — invalid input beyond schema messaging                   |
| `401`  | `unauthorized` — default message `"Invalid API key"`                   |
| `403`  | `forbidden`                                                            |
| `404`  | `notFound`                                                             |
| `409`  | `conflict`                                                             |
| `413`  | `payloadTooLarge`                                                      |
| `422`  | `unprocessable`                                                        |
| `429`  | Reserved on `DomainError` type; report rate limits use Fastify (below) |
| `500`  | Unexpected server errors (`"Internal server error"`)                   |

Report ingest validation failures from Zod return **400** with the first issue message before domain logic runs.

## Rate limiting

`POST /api/v1/reports` is rate-limited with `@fastify/rate-limit`:

| Env                           | Default |
| ----------------------------- | ------- |
| `REPORT_RATE_LIMIT_MAX`       | `120`   |
| `REPORT_RATE_LIMIT_WINDOW_MS` | `60000` |

Key: `key:<keyId>` when the Bearer token parses as an API key shape; otherwise `ip:<ip>`.

Typical 429 body:

```json
{
  "statusCode": 429,
  "error": "Too Many Requests",
  "message": "Rate limit exceeded"
}
```

Clients (including `@automon/node`) may retry `429` with backoff. Do not retry `401` / most `400` / `422` without fixing the request.
