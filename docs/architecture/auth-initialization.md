# Auth initialization

## Rule

> Every protected server page, API route, route handler, and mutation validates the Better Auth session server-side.

Cookie presence in middleware is only an optional early redirect optimization. It is never authorization.

## Lazy singleton (`getAuth`)

`apps/web/src/lib/auth.ts` creates the Better Auth instance lazily and caches it on `globalThis`.

Reasons:

1. **Build-time safety** — Next.js may evaluate route modules during `next build` without production runtime secrets. Eager `loadEnv()` at import time would fail or force baking secrets into the image build.
2. **Runtime validation** — The first real request (or first server render) calls `getServerEnv()`, which validates required configuration through `@automon/config`.
3. **No per-request re-create** — After the first initialization, the same Auth + DB client is reused for the process.

This does **not** weaken authentication: protected helpers call `getAuth().api.getSession(...)` and resolve organization membership from PostgreSQL on every protected request.

## Helpers

| Helper                    | Use                                            |
| ------------------------- | ---------------------------------------------- |
| `resolveAppSession`       | Read validated session + membership            |
| `requirePageSession`      | Pages: redirect to `/login` if unauthenticated |
| `requirePageOrganization` | Pages: require membership                      |
| `requireApiSession`       | API routes: throw `AuthError` → 401            |
| `assertHasRole`           | Role checks → 403                              |

Never trust client-provided `userId`, `organizationId`, or `role`.
