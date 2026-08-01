# Documentation screenshots

PNG assets for the docs site / README live in this directory. **Do not commit screenshots that contain secrets** (API keys, webhook signing secrets, session cookies in DevTools, or real customer data).

## Required captures

| File                    | Screen                                     |
| ----------------------- | ------------------------------------------ |
| `dashboard.png`         | Ops dashboard (`/`)                        |
| `automations.png`       | Automations list (`/automations`)          |
| `automation-detail.png` | Single automation overview                 |
| `run-detail.png`        | Run detail page                            |
| `missing-incident.png`  | Missing list and/or open incident context  |
| `webhook-settings.png`  | Settings → Webhooks (`/settings/channels`) |

## Capture with Playwright

Prerequisites:

1. Local stack up (`pnpm docker:up` or equivalent) with demo seed applied.
2. Web at `http://localhost:3000` (or `WEB_URL` / `WEB_PORT` from `.env`).
3. Playwright browsers installed (`pnpm exec playwright install chromium` if needed).

Default demo login (local only — never production):

- Email: `admin@automon.local`
- Password: `password123`

Run:

```bash
node scripts/capture-screenshots.mjs
```

The script signs in, ensures sample automation/run content exists for detail pages, writes PNGs into `docs/images/`, and avoids leaving revealed API keys in the viewport when possible.

### Manual checklist (if capturing by hand)

1. Sign in as the demo admin.
2. Capture each route listed above at a desktop viewport (~1440×900).
3. Before any screenshot of Integration / API keys / webhook create dialogs, dismiss or hide revealed secrets.
4. Prefer synthetic demo names (`docs-screenshot-*`) over real org data.
5. Do not include browser password managers, OS notifications, or other users’ PII.

## License

Documentation assets are part of the AutoMon repository (Apache-2.0).
