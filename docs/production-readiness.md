# Production operating runbook

Existing production Worker: https://delay-queen.poyiou814.workers.dev/ . Use `wrangler.production.jsonc` and existing `delay-queen-production` D1. Do not create another database or change provider settings for this upgrade.

## Upgrade procedure (explicit approval required)

1. Confirm account with `npx wrangler whoami`, review Git diff and production bindings. Keep credentials, raw responses, backups and private records out of Git.
2. Run the complete local suite, build and Worker dry-run described in the README. Review pending migrations. Migrations through 0023 were previously reported deployed; 0024 adds monitoring history. Confirm actual remote state rather than assuming it. Documentation-only changes do not require deployment or migration.
3. Export a private production D1 backup to a new access-restricted file outside the repository. Verify nonempty output and protect it; an export is not a restore test.
4. List and apply pending remote migrations using the production configuration, then list again. Never seed remote D1.
5. Commit reviewed files and push to the existing intended repository. Deploy using `npx wrangler deploy --config wrangler.production.jsonc` after approval. Verify the production version, login, admin controls and history without triggering unnecessary provider calls.

## Provider operations

FlightAware: 800 requests/$4 estimated reservation cap, single-page lookups at the verified $0.005 estimate, free usage checks excluded from paid budget when the provider breakdown is verified, but counted toward rate limits; incomplete breakdowns remain conservative. Require verified price, licensing, external offsets and fresh account-wide usage. Authorized searches reconcile stale observations automatically by default. If fixed dates expire and UTC rollover is not verified, the default rolling fallback queries at least 32 days of account usage and retains local reservations over the same conservative window; this is not a verified billing cycle and can reduce availability. Set FLIGHTAWARE_ROLLING_BUDGET_ENABLED=false to disable the fallback. Evidence expires after two hours. Scheduled reconciliation requires a due job, with 90-minute refresh target and 60-minute cooldown. No idle reconciliation. Billing timezone is not verified; keep automatic rollover disabled unless verified. Never shift periods or reset counters to manufacture allowance.

AeroDataBox: 190 requests/380 units, two units per attempt, verified request/unit/hard-limit headers and earliest reset. Explicit external offsets required. Accounting takes the maximum of local reservations plus offsets and cumulative verified observations plus reservations potentially absent from each observation (five-minute overlap margin). Local lookback is 32 days; 380 of 400 verified units are available to the application, leaving a 5% buffer. No quota-only polling. Initial bootstrap requires explicit administrator approval. After all reset dimensions of the latest verified observation have elapsed with a clock-skew margin, an authorized search may use a single actual historical lookup to renew evidence, subject to the shared bootstrap lock and existing conservative limits. Set AERODATABOX_AUTO_RENEWAL_ENABLED=false to disable this behavior. Missing or invalid evidence is not renewed blindly. Revalidation of stored evidence does not refresh its timestamps.

Both providers use conservative accounting; external usage and provider fees are not guaranteed by local limits. Review provider portals and current terms. Admin emergency disable stops new requests, not already in-flight calls; re-enable preserves all existing gates. Monitoring remains separately controlled by configuration.

## Retention, backups and rollback

Administrator reports permission for indefinite saved AeroDataBox snapshots and selected FlightAware history; correspondence not independently reviewed. Keep raw exports and sharing within approved scope. The administrator reports approval for retained historical data in annual report images; original correspondence was not independently reviewed. Search caches expire separately. Monitoring events have 30-day active retention; the existing cron handles cleanup. D1 Time Travel and external backups may retain deleted data longer; confirm permitted backup scope separately.

For rollback, stop new provider requests if needed, review the previous Worker version and schema compatibility, and obtain approval before deployment or restore. Prefer compatible code rollback over destructive database rollback. A Time Travel restore overwrites data and can erase later reservations, locks, user edits and quota observations. Preserve current state first; restore-test privately, reconcile conservative usage and verify retention before re-enabling providers. See [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

## Local recovery

Keep private configuration, D1 state and Git bundles outside the repository in access-restricted storage. Do not use broad ignored-file cleanup commands: they can delete credentials and local databases. Stop project-specific development processes before copying or removing local D1 state. Reinstall dependencies with `npm ci` and apply local migrations with `npm run db:local` for a fresh development environment; restore saved local state separately if needed. Never seed production. A backup is not a verified restore.

## Free-tier and outstanding checks

No new cron triggers or external requests are introduced by the admin upgrade. Existing cron runs 96 times/day; monitoring events add D1 writes and on-demand reads. Measure actual Worker CPU, D1 rows read/written and storage in Cloudflare rather than assuming free-tier compliance. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/). Physical iPhone/Safari, OAuth configuration, restore rehearsal and complete monitoring-path verification remain separate checks.
