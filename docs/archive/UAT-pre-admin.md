> Historical reference only; superseded by current repository documentation. Do not execute old deployment or provider instructions.

# 抵累Queen — User acceptance testing

Use fictional information only. This procedure creates a disposable database and local-only test sessions. It does not use your normal local D1 data, Google account, API keys, or live flight providers. Test logins are provided by a separate localhost helper, not by production application code. Wrangler uses a temporary configuration outside the project so it does not load the private .dev.vars file. Everyone using these links can control the disposable test accounts, so use them only on a trusted computer.

## Start and stop

1. In Terminal, go to the project folder and run:

   ```sh
   npm install
   npm run build
   ./scripts/uat.sh
   ```

2. Leave Terminal open. When it says **Disposable UAT ready**, open the following links on the same computer, preferably in separate Chrome profiles or private windows:

   - Administrator: http://localhost:8792/admin
   - Member: http://localhost:8792/member
   - Viewer: http://localhost:8792/viewer
   - Invited person awaiting a code: http://localhost:8792/pending

   Switching links in the same browser profile switches that profile's test account. These sessions last at most 12 hours. If ports 8791 or 8792 are occupied, stop the conflicting local process first. The helper only listens on the local computer; these links do not work on a friend's device.
3. Press **Ctrl-C** in the Terminal running UAT. The temporary Worker, helper, sessions and D1 data are deleted. Restarting creates a fresh environment. Do not use the Google sign-in button in this disposable environment: Google credentials are intentionally fake.

For each test, record **Pass / Fail / Not tested**, the browser and device, and the observed result. Screenshots should contain fictional data only. Don't include invitation codes, cookies, real email addresses, or API keys in reports.

## Fictional starting records

The administrator diary starts with DQ101 (on time), DQ102 (confirmed early arrival), DQ103 (20-minute delay), DQ104 (240-minute delay and an overnight international route), DQ105 (cancelled), DQ106 (unknown delay), DQ107 (upcoming with estimated times), and DQ108 (upcoming overnight route). Member DQ201 and viewer DQ301 each have 30 confirmed departure-delay minutes, producing a leaderboard tie. Airline names and records are fictional. Dates are relative to the day the environment starts. Provider snapshots are synthetic and do not schedule monitoring.

The role links switch the current browser profile's cookie; use separate browser profiles or private windows to keep accounts open at the same time. The pending account cannot read flights until an administrator invitation is redeemed. Restarting resets all test data and invitations.

## Acceptance cases

| ID | Account and action | Expected result | Result / observation |
|---|---|---|---|
| UAT-01 | Admin opens 管理存取權限; create a member invitation with a short expiry and one use. | A code is shown once; settings and use count are visible to admin. | |
| UAT-02 | Pending account redeems the code; try it again from another pending test run. | First redemption joins with the selected role; used or revoked codes fail. Restart UAT to reset accounts. | |
| UAT-03 | Admin revokes an unused invitation and promotes or revokes a test member. | Revoked code fails; revoked account cannot access protected records. Don't revoke the admin. | |
| UAT-04 | Member creates a manual flight, edits its notes, refreshes the page, then deletes it. | The record persists through refresh and disappears after deletion. | |
| UAT-05 | Member adds a fictional flight; open viewer and admin diaries. | Each diary is individually owned; another account cannot edit or delete the member's record. | |
| UAT-06 | Viewer opens their diary and tries an add/edit action. | Viewer can read their own data but cannot modify flights or manage members. | |
| UAT-07 | Member opens 個人設定 and changes leaderboard and completed-history sharing; view the leaderboard from another account. | Only allowed profile/ranking fields and permitted completed history appear. Notes and upcoming flights remain private. | |
| UAT-08 | Member selects 新增航班 → 即將出發, enters `DQ123` and `2025-01-15`, and searches. | Two fictional matches appear; select one and save. These are mock results, not real provider data. | |
| UAT-09 | Repeat UAT-08 in 歷史航班 mode. | The same mock path is used. Real historical provider selection/attribution is not simulated by this local mock. | |
| UAT-10 | With a saved flight, inspect 統計、地圖、護照章、成就 and Wrapped. | Personal features remain available and are not exposed through friends' history. | |
| UAT-11 | Disconnect the browser from the network after loading the app, reload, and select 重新連線; reconnect and select it again. | The offline page appears; after connectivity returns, the app opens. No provider search is initiated. | |
| UAT-19 | Review the new Traditional Chinese copy at mobile and desktop sizes; compare completed flights with 0, 1, 29, 30, 60, 120, 180, 240, 360 and 720 minutes of confirmed departure delay. | The matching reaction appears alongside factual status and minutes. Unknown, upcoming, cancelled and diverted flights must not receive a delay-duration joke; actual early arrival requires confirmed arrival timestamps. Check ties and single-user leaderboards, and no horizontal overflow. | |
| UAT-12 | Trigger a search and rapidly press its button twice. | The button reads 搜尋中… and is disabled until the response finishes. Automated browser tests use a delayed synthetic response to make this visible. | |

## Guardrail cases using automated fixtures

The UAT server deliberately keeps both real providers disabled. Synthetic records demonstrate estimated versus confirmed fields, but the interactive server cannot simulate quota thresholds, per-user provider limits, expired quota observations, upstream failures, or a live provider shutdown. Those scenarios are exercised by the automated fixtures below; their results appear in Terminal, not as interactive screens. These are exercised by disposable automated tests with mocked/intercepted responses, rather than by changing real account usage:

```sh
npm test
DQ_D1_TEST=1 npx vitest run tests/*.integration.test.ts
./scripts/test-local-d1.sh
```

| ID | Check | Expected result |
|---|---|---|
| UAT-13 | Cross-provider manual search/refresh limits and concurrent reservations | At most three new outbound attempts/minute and ten/ten minutes per user; cached responses do not add reservations. A limit response is HTTP 429 with Retry-After. |
| UAT-14 | Quota warnings and exhaustion | 80% informational; 90% prominent. Unavailable allowance blocks new outbound requests and allows manual entry. |
| UAT-15 | Provider errors, invalid responses, timeouts and duplicates | Friendly messages, no raw error bodies or credentials; no automatic repeat. |
| UAT-16 | Scheduled completion, cancellation, missing gate arrival and outage | Correct state and bounded follow-up; no actual provider calls. |
| UAT-17 | Expired quota and historical snapshots | Stale quota cannot authorize a new request; expired temporary data is inaccessible and cleanup preserves user data. |
| UAT-18 | Offline and privacy browser checks | Static fallback works; private API responses are not cached. |

For individual simulations, run the following commands from the project folder in a **second Terminal**. They use mocked responses and isolated databases; they do not change the running UAT diary or real quota:

```sh
# 80%, 90%, and exhaustion thresholds
npx vitest run tests/provider-warning.test.ts
# Atomic per-user limits and budget exhaustion
DQ_D1_TEST=1 npx vitest run tests/budget.integration.test.ts tests/provider-routes.integration.test.ts
# Expired observations and quota renewal
DQ_D1_TEST=1 npx vitest run tests/reconciliation.integration.test.ts
# Provider network failures, timeouts, and upstream errors
DQ_D1_TEST=1 npx vitest run tests/provider-runtime.integration.test.ts
```

For provider shutdown, open 管理存取權限 → 航班 API 用量 as admin to see that the providers are disabled; this local UAT configuration does not offer an interactive switch to activate or simulate the real services. Automated outage and disabled-provider checks are included in `tests/tracking.integration.test.ts` and the browser suite.

Record the actual test output; a mocked test is not evidence of a live-provider or real-device result. The simulated warnings and failure tests do not change the real local database or provider account counters.

## Separate real-device and Google checks

Only when separately approved, start the normal local application on its configured origin and sign in using the configured Google OAuth account. Verify state/nonce sign-in, invitation-only access, revocation and expiry using real accounts; do not share credentials. A localhost URL on a computer is not localhost on an iPhone. Physical iPhone/PWA and HTTPS testing should use an authorized, correctly secured reachable test environment with the appropriate OAuth origin; do not expose the disposable UAT helper to the network. Live providers and automatic monitoring must remain disabled unless separately approved.

## Refinement and flight history

The next fresh disposable environment seeds fictional AeroDataBox-style snapshots DQ109 and DQ110 with approximate delays and separate runway times. These fixtures have not been added to an already running UAT database; restarting the helper deletes that database and its current work. Do not restart it until you are ready to discard that work.

Historical snapshot values are temporary and are excluded from the permanent export and Wrapped. Approximate completed-flight delays are shown as reference information and may contribute to personal statistics while the snapshot remains available. Entered delay minutes remain independent diary data. Use 編輯 to enter independent actual times with an explicit UTC offset. Test conflict handling with the scheduled time and entered delay; leaving the delay blank is allowed. DQ112 is a fictional FlightAware-shaped mock; DQ113 retains an independent manual time after an expired fictional snapshot.

For this refinement session only, a second isolated instance was started on ports 8891/8892, leaving the original 8791/8792 instance intact. Use `http://localhost:8892/admin`, `/member`, `/viewer`, or `/pending` on that helper to examine the new snapshots. These instances have separate disposable databases; browser profiles share cookies across ports, so use separate browser profiles to avoid switching sessions unexpectedly.


To start a separate preview without changing a running UAT instance:

```sh
DQ_UAT_WORKER_PORT=9191 DQ_UAT_LOGIN_PORT=9192 ./scripts/uat.sh
```

This creates a new disposable database. Stopping it deletes that new instance only; it does not change instances on other ports. Use separate browser profiles because localhost cookies are shared across ports.

In the updated 9192 preview, DQ109 and DQ110 show temporary historical reference times, DQ112 is a fictional FlightAware-shaped gate-time example, and DQ113 demonstrates independently entered information after a historical snapshot has expired. Test the all-years search under 航班紀錄 → 全部航班. Existing UAT instances on 8792 and 8892 have not been reset and retain their prior data.

The administrator API cards show verified usable allowance separately from configured ceilings and locally recorded reservations. The progress state follows the backend's most restrictive budget ratio; unavailable or unverified providers are shown neutrally. The FlightAware reconciliation action may contact FlightAware when server safeguards permit it, so leave the UAT mock configuration in place. AeroDataBox revalidation only checks stored observations. The member table separates FlightAware manual and monitoring reservations; AeroDataBox's existing reservation records cannot distinguish initialization from ordinary searches.

## Production refinement preview

A separate fictional-data preview can be started without changing the older UAT instances:

```sh
DQ_UAT_WORKER_PORT=9391 DQ_UAT_LOGIN_PORT=9392 ./scripts/uat.sh
```

Use `http://localhost:9392/admin`, `/member`, `/viewer`, or `/pending` on the same computer; links switch the current browser profile's disposable account. This environment uses mock data, fake credentials, a temporary D1 database and disabled live providers. Stopping the process deletes only this preview's temporary data. Its mock provider does not simulate the full FlightAware pending-confirmation workflow; that workflow's cache authorization and expiration are covered by isolated D1 tests.

**Known limitation:** older permanent flight values have no per-field source marker. To avoid overwriting independent corrections, provider updates currently preserve existing non-null delays and nonempty airline/airport fields. This also preserves older provider-sourced values when a new provider response differs; independently cleared null values cannot be distinguished from missing data. Do not deploy this behavior as a complete provenance-aware correction system without resolving and testing those cases. Refresh feedback is based on provider snapshot comparison, and individual outcome and pending-confirmation lifecycle scenarios still require additional browser acceptance testing.

### Provenance work still pending

Migration 0016 records legacy fields separately. Worker reads, edits, and FlightAware refreshes now use manual and cleared overrides for airline, airports, operational status, and delays. Actual-time overrides, the override-reset control, JSON override portability, provider confirmation, and shared-statistics consistency are not complete. Do not apply this migration to production until those paths are implemented and verified. The conflict notice in expanded flight details only identifies cases where a recorded delay can be compared with available provider data; it is not a replacement for provenance. Treat this as a deployment blocker for the requested correction workflow.

Disposable regression tests now cover scheduled pending confirmation, owner-only cached selection, no second lookup on confirmation, multiple reminder items, reload, and stale refresh notices after navigation. These mocked tests do not establish full real sign-out/sign-in, every expired-cache browser path, or end-to-end provenance behavior.
