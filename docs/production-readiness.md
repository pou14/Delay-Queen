# Production operating runbook

Existing production Worker: https://delay-queen.poyiou814.workers.dev/ . Use `wrangler.production.jsonc` and existing `delay-queen-production` D1. Do not create another database or change provider settings for this upgrade.

## Upgrade procedure (explicit approval required)

1. Confirm account with `npx wrangler whoami`, review Git diff and production bindings. Keep credentials, raw responses, backups and private records out of Git.
2. Run the complete local suite, build and Worker dry-run described in the README. Review pending migrations. Migrations through 0023 were previously deployed; 0024 is the pending monitoring history upgrade. Confirm actual remote state rather than assuming it.
3. Export a private production D1 backup to a new access-restricted file outside the repository. Verify nonempty output and protect it; an export is not a restore test.
4. List and apply pending remote migrations using the production configuration, then list again. Never seed remote D1.
5. Commit reviewed files and push to the existing intended repository. Deploy using `npx wrangler deploy --config wrangler.production.jsonc` after approval. Verify the production version, login, admin controls and history without triggering unnecessary provider calls.

## Provider operations

FlightAware: 800 requests/$4 estimated reservation cap, single-page lookups at the verified $0.005 estimate, free usage checks counted toward requests. Require verified price, licensing, period, external offsets and fresh account-wide usage. Evidence expires after two hours. Scheduled reconciliation requires a due job, with 90-minute refresh target and 60-minute cooldown. No idle reconciliation. Billing timezone is not verified; keep automatic rollover disabled unless verified. Never shift periods or reset counters to manufacture allowance.

AeroDataBox: 190 requests/380 units, two units per attempt, verified request/unit/hard-limit headers and earliest reset. Explicit external offsets required. No quota-only polling. Bootstrap only for an actual needed historical flight with existing explicit approval, cooldown and quota gates. Revalidation of stored evidence does not refresh its timestamps.

Both providers use conservative accounting; external usage and provider fees are not guaranteed by local limits. Review provider portals and current terms. Admin emergency disable stops new requests, not already in-flight calls; re-enable preserves all existing gates. Monitoring remains separately controlled by configuration.

## Retention, backups and rollback

Administrator reports permission for indefinite saved AeroDataBox snapshots and selected FlightAware history; correspondence not independently reviewed. Keep sharing, exports and report images restricted. Search caches expire separately. Monitoring events have 30-day active retention; the existing cron handles cleanup. D1 Time Travel and external backups may retain deleted data longer; confirm permitted backup scope separately.

For rollback, stop new provider requests if needed, review the previous Worker version and schema compatibility, and obtain approval before deployment or restore. Prefer compatible code rollback over destructive database rollback. A Time Travel restore overwrites data and can erase later reservations, locks, user edits and quota observations. Preserve current state first; restore-test privately, reconcile conservative usage and verify retention before re-enabling providers. See [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

## Free-tier and outstanding checks

No new cron triggers or external requests are introduced by the admin upgrade. Existing cron runs 96 times/day; monitoring events add D1 writes and on-demand reads. Measure actual Worker CPU, D1 rows read/written and storage in Cloudflare rather than assuming free-tier compliance. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/). Physical iPhone/Safari, OAuth configuration, restore rehearsal and complete monitoring-path verification remain separate checks.
