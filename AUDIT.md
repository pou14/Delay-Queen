# Current audit — 2026-12-17

This is a source and reported local-test review, not an independent security audit. The earlier audit is preserved in Git history; its pre-launch findings, six-day retention assumptions and test counts are historical, not current operating instructions.

## Current safeguards

Google OAuth state, PKCE, nonce and signed-token checks; hashed sessions and invitations; owner-scoped CRUD; same-origin mutations; no-store API responses and security headers. Provider budgets use atomic D1 reservations, conservative account-wide accounting, locks, cache, verification and emergency switches. Saved historical data contributes to private achievements under administrator-reported permission. Sharing and export restrictions remain separate.

## Implemented admin and reliability safeguards

Migration 0024 adds monitoring history with 30-day active retention and administrator-only access. Provider switches support disable and re-enable without bypassing licensing, quota or configuration checks. The administrator reports all regression and dedicated storage tests passed, including authorization, retry metadata, deletion, retention and timeline limits. The current source also guards duplicate saves and stale search responses, provides retryable login/airport loading errors, bounds Google requests to ten seconds, and batches related flight updates. The administrator reports local tests passed. Current production version and remote migration state were not independently verified.

## Remaining risks and limitations

- AeroDataBox reconciliation uses cumulative observations plus potentially unreflected reservations, with a five-minute overlap margin and a rolling 32-day local ledger. This reduces double counting but is not proof of exact provider billing or complete coverage of delayed reports. FlightAware reconciliation is unchanged.

- Not every monitoring execution path has dedicated end-to-end event assertions. Shared updates may log only the initiating flight; failures have generic outcomes. Historical events cannot be reconstructed.
- Existing cron performs cleanup even when monitoring is disabled; actual production CPU and D1 usage need measurement. Active deletion is not deletion from Time Travel or backups.
- External account usage and delayed provider reports cannot be fully controlled by D1. The $4 reservation is not a provider-side spending cap. Billing timezone remains unverified; do not assume automatic rollover.
- Emergency disable cannot cancel requests already in flight. Re-enable does not establish verified quota.
- Provider permissions are administrator-reported; original correspondence and backup scope were not independently reviewed.
- Physical iPhone/Safari, accessibility, independent security review, restore testing and comprehensive live-provider verification remain outstanding. Local Chromium and mocked tests do not establish these results.
- Avoid destructive schema cleanup or restoring old counters without reviewing newer records and reservations.

See the [current runbook](docs/production-readiness.md) for upgrade and rollback procedures.
