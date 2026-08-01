## Summary

<!-- What changed and why. -->

## Checklist

- [ ] `pnpm format:check`, `pnpm lint`, and `pnpm typecheck` pass locally
- [ ] `pnpm test` covers new/changed behavior (or explain why not)
- [ ] Domain logic stays in `packages/domain` (not in routes/UI)
- [ ] Organization context is enforced for tenant-scoped operations
- [ ] Secrets, API keys, and channel credentials are never logged or returned after reveal
- [ ] Docs / `CHANGELOG.md` updated when user-facing or operator-facing behavior changes
- [ ] Security-sensitive changes called out in the PR description

## Test plan

<!-- How reviewers can verify. -->
