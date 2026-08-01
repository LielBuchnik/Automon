# Authentication

AutoMon uses two auth mechanisms with a hard split of audiences.

## Web sessions (Better Auth)

Dashboard users sign in with email/password via Better Auth.

- Config: `BETTER_AUTH_SECRET` (≥32 chars), `BETTER_AUTH_URL`, `WEB_URL`
- Tables: `user`, `session`, `account`, `verification`
- Organization membership comes from `organization_memberships` in PostgreSQL

**Rule:** Cookie presence in middleware is never authorization. Every protected server page, route handler, and mutation validates the session server-side. Details: [Auth initialization](../architecture/auth-initialization.md).

Roles: `admin`, `member`, `viewer` — see [Security](../security.md).

## API keys (machine reporting)

Reporting clients call the Fastify API with:

```http
Authorization: Bearer am_live_<keyId>_<secret>
```

### Format

```text
am_live_<32 hex keyId>_<64 hex secret>
```

- Generated once; the full token (`fullKey`) is shown at create/rotate time and never stored in plaintext.
- Stored: `key_id` + `secret_hash` = `HMAC-SHA256(API_KEY_PEPPER, keyId + ":" + secret)` (hex).
- Default permission: `reports:write`.
- Keys are bound to an organization and automation environment.

### Lifecycle (admin only)

| Action     | Behavior                                                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Create** | Mint key for an automation slug + environment                                                                                                                  |
| **Rotate** | New key; old key remains valid until overlap ends. Overlap: `none` \| `15m` \| `1h` (default) \| `24h`. Sets `replaced_by_key_id` + `rotation_overlap_ends_at` |
| **Revoke** | Sets `revoked_at`; overlap end = now                                                                                                                           |

Auth rejects revoked, expired, or post-overlap replaced keys with a generic `"Invalid API key"` (401).

Never log API keys. Prefer env vars such as `AUTOMON_API_KEY` in CI and local scripts.

## Which to use

| Client                                  | Mechanism                               |
| --------------------------------------- | --------------------------------------- |
| Browser / ops UI                        | Better Auth session                     |
| CI, cron, Jenkins, K8s CronJob, scripts | Bearer API key → `POST /api/v1/reports` |
