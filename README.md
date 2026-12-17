# 抵累Queen

Private flight diary and friends leaderboard for a small invited group. Traditional Chinese (Taiwan) and English, mobile-first React/TypeScript/Vite, Cloudflare Workers and D1, MapLibre/OpenFreeMap and [OurAirports](https://ourairports.com/data/).

Production: https://delay-queen.poyiou814.workers.dev/

## Features

- Personal flight history, manual entry, flight-number/date lookup, filters, map, passport, statistics and annual Wrapped with completed flights, delay count and minutes, airline rankings, outcomes and monthly charts. The bilingual 2160 × 2700 PNG adds delay rate, average and longest delay; supported devices can share the image, with download fallback.
- Google OAuth, invitations, admin/member/viewer roles, owner-scoped records and manual field overrides including explicit clears and reset.
- Achievement System 2.0: 26 achievements, five tiers each (130 levels), persistent unlocks, progress, level sorting, rarity filters and in-app notifications. Saved AeroDataBox history contributes to permanent unlocks; later edits or deletions do not revoke earned levels.
- Friends leaderboard: aggregate delay statistics, completed-flight totals and time filters. Private notes, upcoming flights and emails are excluded. Leaderboard participants share up to six recent achievements at their highest unlocked levels. Personal maps, passport and Wrapped are not shared.
- Private JSON import/export preserves independent fields and manual timestamps; duplicates are skipped. Independent JSON exports exclude restricted provider snapshots. Private statistics and Wrapped use retained historical flight data; the administrator reports approval for inclusion in annual report images. Do not infer permission to redistribute raw provider data.
- Account display preferences, dashboard module customization and bilingual UI. Static PWA offline fallback; protected data and live map tiles require connectivity.

## Local development

Run `npm ci`, copy `.dev.vars.example` to private `.dev.vars` if needed, configure Google OAuth and register `http://localhost:8787/api/auth/google/callback`. Keep live providers disabled for development. Run:

```sh
npm run db:local
npm run build
npx wrangler dev --ip localhost --port 8787
```

Sign in as the configured administrator and invite other accounts. Members manage their own records; viewers are read-only. Admin monitoring metadata is a separate privileged view, not permission to edit another diary. Legacy unassigned flights require explicit assignment. Never commit credentials or local databases.

For fictional local records use `DQ_SEED_EMAIL=you@example.com npm run db:dev-flights:seed` and the matching `npm run db:dev-flights:cleanup` with the same environment variable. Both scripts force local D1. See [UAT](UAT.md) for disposable test accounts.

## Provider safeguards

| Provider | Global application ceilings | Verification |
|---|---|---|
| FlightAware | 800 outbound requests, $4 estimated reservations per verified period | Account-wide usage reconciliation, verified price and period, conservative offsets |
| AeroDataBox | 190 requests, 380 units per verified quota period | Valid quota headers, conservative offsets, two units per lookup |

FlightAware reserves $0.005 per single-page lookup; free usage checks still count toward the request cap. AeroDataBox uses a 20-unit buffer against the previously observed 400-unit allowance. Failed attempts remain counted. AeroDataBox accounting takes the maximum of local reservations plus configured external offsets and verified cumulative provider observations plus potentially unreflected reservations (five-minute overlap margin). The local ledger uses a rolling 32-day lookback. The 380-unit ceiling preserves 20 of the verified 400 units (5%). FlightAware accounting remains separate and conservative. These are application safeguards, not guaranteed provider billing caps. Cache, locks and shared manual limits (three/minute and ten/ten minutes per user) reduce duplicate calls. Missing or expired evidence fails closed. Manual entry remains available.

Add Flight displays tab-specific warnings at 75%, 90%, 95% and exhaustion. FlightAware warnings are conservative estimates, not exact live remaining counts; AeroDataBox can show estimated remaining searches. Manual entry hides warnings. Actual provider routing depends on flight date, not only the selected tab. Admin usage warnings retain their separate thresholds.

The existing 15-minute cron performs housekeeping and eligible monitoring. Scheduled FlightAware reconciliation remains tied to due monitoring jobs (90-minute freshness target, 60-minute cooldown); there is no independent idle reconciliation. Usage evidence expires after two hours. AeroDataBox does not perform quota-only renewal calls. See the [runbook](docs/production-readiness.md) for operational safeguards.

The administrator reports written permission for FlightAware private sharing and selected permanent history, and AeroDataBox backfill and indefinite saved snapshot retention. Correspondence was not independently reviewed. Saved snapshots remain until flight/account deletion; search caches still expire. Permission scope must be checked separately for raw exports, sharing and backups; annual report inclusion is administrator-reported as approved. Verify current provider terms and configuration before activation.

## Admin controls and reliability

Migration 0024 adds per-flight monitoring history. Administrators can load timelines with check outcomes, failure counts and next retry times. Events are retained for 30 days, limited to 100 per timeline and removed with deleted flights. No raw provider responses or credentials are logged. Usage cards expose emergency disable and re-enable with confirmation. Re-enabling does not bypass existing gates or cancel in-flight requests. No additional external calls or cron triggers are introduced. Flight entry guards duplicate submissions and ignores stale search responses. Login and airport loading failures expose retry states; Google requests have a ten-second timeout. Related flight identity and manual-time updates use a guarded D1 batch. Achievement synchronization is refreshed after successful mutations.

## Verification and deployment

```sh
npm test
DQ_D1_TEST=1 npx vitest run --testTimeout=30000 --reporter=verbose
npm run build
npx wrangler deploy --dry-run --config wrangler.production.jsonc
git diff --check
```

Use `npm run test:e2e` or `./scripts/test-local-d1.sh` for browser checks. The administrator reported the combined local suite passing; exhaustive monitoring-path and physical-device verification remain separate. Production upgrades require a private D1 backup, migration review and explicit deployment approval. See [runbook](docs/production-readiness.md), [implementation report](docs/implementation-report.md), [audit](AUDIT.md) and [airline data](docs/airline-data.md).
