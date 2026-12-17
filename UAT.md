# User acceptance testing

Use fictional records and disposable local D1. Never use real provider keys or private itineraries in test reports.

```sh
npm ci
npm run build
./scripts/uat.sh
```

Open localhost:8792/admin, /member, /viewer or /pending in separate browser profiles. The helper uses fake credentials and disabled live providers; do not use real Google sign-in. Use Ctrl-C to stop the helper; verify its Worker and Python processes and listening ports have actually exited before removing disposable directories. Record Pass/Fail/Not tested and device for each case.

| Case | Expected behavior |
|---|---|
| Invitation, redemption, revocation | Role and expiry enforced; revoked access denied |
| Member CRUD and viewer access | Owner isolation; viewer read-only |
| Manual corrections and reset | Overrides and explicit clears persist; identity changes handled safely |
| Mock lookup and confirmation | Correct selection, no duplicate request, manual fallback |
| Personal history, map, passport, Wrapped | Correct owner data and mobile layout |
| Achievement collection | 26 cards, five tiers, progress and filters; earned levels persist |
| Historical achievement baseline | Saved AeroDataBox history counts; baseline does not flood notifications |
| Friends privacy | Recent six achievements for leaderboard participants; notes/upcoming excluded; verify complete leaderboard on Home and Statistics |
| Language and preferences | Switch both languages; verify persistence, dashboard and map preferences |
| Wrapped export | Compare selected-year totals including retained historical data; verify 2160 × 2700 PNG, share/download and cancellation |
| Reliability | Rapid duplicate saves, stale lookup after date/mode change, retryable login/airport failures, achievement refresh and atomic identity changes |
| AeroDataBox accounting | Overlapping observations, external offsets, recent reservations, expiry and atomic ceiling enforcement using mocks |
| Quota banners | 75/90/95/exhausted, correct tab, hidden in manual mode; no extra external calls |
| Admin provider controls | Confirmation, disable/re-enable, status updates; non-admin denied; no bypass of quota gates |
| Admin monitoring history | Empty state, expandable timeline, outcomes, failures and next retry; non-admin denied |
| Retention and deletion | 30-day active history, 100-event limit, cascade deletion |
| Offline and responsive UI | Offline fallback; no private API caching; no horizontal overflow |

## Automated checks

```sh
npm test
DQ_D1_TEST=1 npx vitest run --testTimeout=30000 --reporter=verbose
npm run build
npx wrangler deploy --dry-run --config wrangler.production.jsonc
git diff --check
```

For browser coverage use `./scripts/test-local-d1.sh` or `npm run test:e2e`. The disposable UI cannot reproduce all upstream failures or quota observations; use mocked integration fixtures. Test real Google OAuth, physical Safari/PWA and production behavior separately with explicit authorization. Never initiate a live lookup solely to populate a timeline.
