# Current implementation report — 2026-12-17

Source and reported local-test review; not a production security certification.

- React/TypeScript/Vite client, Worker API and D1. Google OAuth with state, PKCE, nonce, signed-token validation, hashed sessions and invitation redemption. Admin/member/viewer roles and owner-scoped CRUD.
- Flight lookup and explicit confirmation, manual fallback, independent actual times, field-level overrides and explicit clears. Retained historical snapshots contribute to private views and permanent achievements. Independent exports omit restricted snapshot data.
- Achievement System 2.0: 26 definitions, 130 levels, persistent unlocks, silent legacy baseline and in-app notifications. Friends receive up to six recent highest-level achievements through leaderboard participation. No private notes or upcoming flights shared.
- Provider budgets: FlightAware 800 requests/$4 estimated spend; AeroDataBox 190 requests/380 units. Atomic reservations, verification, conservative offsets, cache and rate limits. Tab-specific warning levels 75/90/95/100; unknown allowance does not produce an invented count.
- Existing cron runs every 15 minutes. Monitoring and scheduled reconciliation remain separately gated; reconciliation requires a due job. No new provider polling.
- Migrations 0020–0023 add achievement unlocks, legacy baseline, notification state and historical baseline. Migration 0024 adds monitoring events for monitoring history.
- Admin release: on-demand per-flight history, outcomes, failures and retry times, 30-day retention and 100-event timeline limit; emergency disable/re-enable in usage cards. Existing authorization and quota gates remain.

## Recent implementation

- Traditional Chinese and English UI, persistent display preferences, responsive admin member list and achievement rarity sorting.
- Annual Wrapped uses selected-year diary records, with bilingual high-resolution PNG, native file sharing when supported and download fallback.
- AeroDataBox accounting avoids adding the entire local ledger to provider totals; a five-minute overlap margin and 32-day local lookback remain.
- Duplicate-save and stale-search guards, retryable loading errors, achievement refresh, ten-second Google timeout and guarded D1 batch updates.
- Repository cleanup retains all migrations, tests and active components; old assets and archived documentation remain recoverable from Git history.

## Verification

Administrator reports the full local regression suite, dedicated monitoring storage tests, build and Worker dry-run passed. Historical integration fixtures were updated to include achievement dependencies; the concurrency test was rerun with a 30-second timeout. No new live provider calls were required. The latest source includes bilingual preferences, achievement sorting, complete Home leaderboard, high-resolution Wrapped export, corrected AeroDataBox accounting and submission reliability improvements. The administrator reports the subsequent regression tests and cleanup build passed. Production version and migration 0024 status require independent confirmation. Direct storage tests do not establish complete check-path coverage. See [UAT](../UAT.md) and [audit](../AUDIT.md).
