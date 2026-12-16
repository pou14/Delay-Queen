> Historical reference only; superseded by current repository documentation. Do not execute old deployment or provider instructions.

# 抵累Queen

抵累Queen is a private individual flight diary and friends leaderboard based on the V5 reference in `reference/delay-queen-v5.html`. The app uses React, a Cloudflare Worker and D1. The map uses MapLibre and OpenFreeMap; airport data comes from [OurAirports](https://ourairports.com/data/). Live flight providers are disabled by default.

## Local setup

1. Run `npm install` and, if needed, copy `.dev.vars.example` to `.dev.vars`. Keep `.dev.vars` private. Set the Google OAuth web client ID and secret, `ADMIN_GOOGLE_EMAIL`, and the registered `GOOGLE_REDIRECT_URI` (`http://localhost:8787/api/auth/google/callback`). Add the intended accounts as test users if the OAuth consent screen is in External Testing mode.
2. Run `npm run db:local` to apply all pending local migrations. The migrations preserve existing flight and account records; an older authentication migration invalidates legacy password sessions. The newer migrations add preferences, provenance, provider accounting and historical snapshots.
3. Run `npm run build`, then `npx wrangler dev --ip localhost --port 8787`. Open `http://localhost:8787` and sign in as the configured administrator. The OAuth redirect must match the registered origin.
4. Under Manage access, create a one-use invitation and copy its code. Other Google users must redeem an invitation. New invitations default to member; members can manage only their own flights. Viewers are read-only and can see their own records. Administrators manage access but do not receive automatic access to other diaries. Administrators can promote viewers and revoke access.

Sessions use random opaque tokens stored as hashes; no session secret setting is required. Real Google OAuth and production configuration still need independent verification before deployment.

Before deployment, update the Google OAuth consent-screen application name and logo to 抵累Queen and 倒楣航空俱樂部 in Google Cloud Console. This repository does not change external OAuth console settings.

## Individual diaries and friends

Every new flight is owned by the signed-in account. Administrators cannot read another person’s private diary through ordinary flight endpoints. The ownership migration leaves pre-existing shared flights unassigned; they remain in D1 and are hidden from personal diaries until an administrator uses **Manage access → Assign existing shared flights** to choose an owner. No record is automatically assigned, duplicated or deleted. Monitoring jobs for unassigned records are paused until assignment. Apply migrations before starting the updated application.

Profile settings control the display name, emoji avatar, leaderboard participation and completed-history sharing. Both sharing settings default to on for new accounts. Existing accounts keep their previous settings and see a one-time request to confirm them; existing accounts without a saved profile remain private until they choose. The leaderboard has two rankings: total known departure delay minutes and delayed-flight count, with all-time and yearly filters. Each ranking card also shows the member's delayed-flight count and completed-flight total. A ranking card opens completed flight history only when its owner permits it. Upcoming flights, personal notes and emails are not shared. Temporary AeroDataBox snapshots are excluded from shared history and rankings. Personal maps, passport stamps, achievements and Wrapped remain private, and their former sharing endpoints are disabled.

For local UI testing only, `DQ_SEED_EMAIL=you@example.com npm run db:dev-flights:seed` inserts 18 clearly marked fictional records for the specified existing local account. Re-running it is idempotent. Use the same `DQ_SEED_EMAIL` with `npm run db:dev-flights:cleanup` to remove only records carrying this seed tag. Substitute your local account email; do not commit it. Both scripts force Wrangler's `--local` mode; they never target remote D1. Fictional records are excluded from friends' completed-history responses and personal exports.

## Flight lookup and monitoring

The default provider is mock. `DQ123` on `2025-01-15` returns two fictional matches and `DQ124` returns one; manual entry is always available. The app checks for an existing matching record before searching. Select the correct provider result explicitly: codeshares and multiple legs can make a number and departure date ambiguous. Missing fields, uncertain time zones, unavailable results and flights outside provider coverage require manual entry. Times are shown in UTC.

The 15-minute Cloudflare Cron Trigger handles up to three due jobs per invocation. For a manually entered unconfirmed flight, an initial job is scheduled no earlier than 36 hours before its UTC date; a live match must then be selected and confirmed. Confirmed FlightAware flights are checked at roughly 24 hours, 3 hours and 1 hour before the current estimated departure, and 15 minutes afterward; departed and in-flight flights are checked at most every three hours or near expected arrival. A landed flight without confirmed gate arrival is checked every three hours. Confirmation of gate arrival, cancellation or diversion stops monitoring. Follow-up stops at the earlier of 48 hours after scheduled departure or 12 hours after expected arrival; the ordinary eight-day lookup window also stops unresolved FlightAware jobs without a usable schedule. Failed checks back off from 15 minutes to at most six hours. Cron timing and the one-hour shared cache can delay or eliminate a check. Manual refresh has a 15-minute cooldown, and editing or deleting a flight removes its monitoring job. Provider selection and identity confirmation remain required.

The scheduler always purges expired temporary data, even when providers and monitoring are disabled. Scheduled FlightAware monitoring requires `AUTOMATIC_MONITORING_ENABLED=true`; real requests additionally require the FlightAware provider, licensing, budget, reconciliation and kill-switch gates. Scheduled reconciliation also requires `FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED=true`: only a due FlightAware job triggers it, observations are refreshed after 90 minutes when needed, and a failed or successful attempt is not repeated for at least 60 minutes. Concurrent cron invocations share a D1 claim. Manual searches and refreshes do not initiate reconciliation automatically. Local Wrangler does not fire cron without an explicit scheduled invocation.

For planning only, assume one initial search, normal confirmation at least 24 hours before departure, no delays or failures, a cold cache, and no overlap between flights. A two-hour flight then uses about five monitoring lookups plus the initial lookup and four free account checks: about **10 outbound requests and $0.03**. A 12-hour flight may use about eight monitoring lookups plus the initial lookup and seven free account checks: about **16 outbound requests and $0.045**. For 10/20/40/60 flights these illustrative totals are 100/200/400/600 requests for short flights and 160/320/640/960 for long flights. Delays, duplicate flights, cache hits, missing arrival data, cron timing, account-report lag and failed calls change these figures; the 60-long-flight example already exceeds the 800-request limit. Reported provider totals are added to local reservations, so the app may pause well before those totals. No monthly capacity is guaranteed.

### FlightAware

FlightAware uses one page only, with no premium historical endpoint or automatic retries. Each outbound attempt atomically reserves one request and 5,000 microdollars ($0.005) in D1, including failures. Limits cannot exceed 800 requests or $4 in reserved estimates per verified billing period, leaving $1 of the stated $5 allowance as a buffer. Set `FLIGHTAWARE_PRICE_VERIFIED=true` only after verifying the current single-page price. A shared cache, database request lock and rate limits reduce duplicates. The published price is $0.005 per result set; the estimate is not a provider-side spending cap. Check [current pricing](https://www.flightaware.com/commercial/aeroapi/) and the [Personal license](https://www.flightaware.com/commercial/aeroapi/AeroAPI_Personal_License_Jan2025.pdf) before use.

The user has reported written approval for private shared use and permanent retention of the selected shared flight-history fields. Shared use also requires `FLIGHTAWARE_SHARED_APPROVED=true` and `FLIGHTAWARE_HISTORY_APPROVED=true`. Each personal record retains permitted airline, route, final outcome and confirmed delays when available, with FlightAware provenance. Temporary provider snapshots and identifiers have separate expiry. If the two shared approval flags are false, live FlightAware data remains limited to the configured administrator/licensee. An unconfirmed live match is never attached automatically to an existing flight.

### AeroDataBox historical backfill

The user has reported written approval to use AeroDataBox for backfill alongside FlightAware. Historical lookup is separately disabled unless its key, approval flag, enable flag and explicit unit limit are configured. The published Basic plan currently lists a maximum 400 units per month and the single-day flight-status endpoint uses two units; limits and plan coverage can change. The app caps configured requests at 190 and units at 380, but the local configuration is 190 requests/380 units. The administrator confirmed no external AeroDataBox use, and the observed Basic-plan quota supports the 20-unit buffer. Review external usage again before enabling the provider. Each attempt reserves two units atomically, is rate-limited to one per second, requests one local departure day with optional paid extras disabled, and never follows pagination. Its accounting is independent of FlightAware. Actual provider charges and any account-wide usage outside this app must be checked with the provider. See [pricing](https://rapidapi.com/aedbx-aedbx/api/aerodatabox/pricing) and the [API specification](https://doc.aerodatabox.com/docs/openapi-rapidapi-v1.json).

Flight search cards and expanded flight details use each provider-supplied valid airport timezone when available; otherwise timestamps are labeled UTC. Estimated and confirmed differences are shown separately, including early arrivals, without changing the nonnegative confirmed delays used by statistics.

Saved AeroDataBox historical snapshots are retained until their flight or account is deleted, based on the administrator’s reported provider permission. They contribute to private statistics and the on-screen annual recap; independent-only data is used for shared histories, JSON exports, report images and retained achievement state. Approximate values and linked attribution remain visible. Lookup results still use the one-hour cache; quota expiry and provider safeguards are unchanged.

## User acceptance testing

Use [UAT.md](UAT.md) for the disposable local acceptance environment and test cases, and the [implementation report](docs/implementation-report.md) for the current source review. It creates temporary test sessions outside production code and does not call live flight providers.

## Production preparation

See the [production readiness and operating runbook](docs/production-readiness.md) for deployment gates and provider safeguards. The administrator reports that AeroDataBox permits indefinite retention of saved historical data; this does not authorize additional sharing or export. Provider activation remains separately authorized.

## Reconciliation and controlled live testing

Both providers and automatic flight monitoring remain disabled until explicitly configured. No real request is authorized by these instructions alone. The provider emergency switches still stop new requests. The admin usage panel reports paused or unverified quota states and supports the actions below.

### FlightAware

`GET /account/usage` is documented as free and supports `all_keys=true`; reported totals can lag by 10–20 minutes. The app reserves and counts the free usage check against its 800 outbound-request limit and rate limit, fetches account-wide totals, and keeps a per-period high-water mark. It adds **all** local reservations and free checks plus configured external offsets to that provider total. This intentionally double-counts some usage because the provider does not identify exactly which reservations are reflected. Local reservations from the 30 minutes before a period boundary also carry into the next period to cover in-flight requests and reporting delay. A lower or delayed provider total never releases reservations. Responses older than two hours stop authorizing paid lookups; when separately enabled, cron reconciles only for a due monitoring job, with a 90-minute refresh target and a 60-minute retry cooldown. Failed or malformed usage checks stay counted and cannot lower the high-water mark. The app counts free usage checks toward the 800-request cap too, so usage checks and conservative double-counting can substantially reduce the number of flight lookups available. All accounting and the $4 ceiling remain global in D1. The request, flight-request and spending limits and both external-usage offsets must be explicit valid nonnegative values; missing or malformed settings block outbound requests. Usage from another app after the last provider report cannot be observed until the provider reports it; stop other clients or maintain conservative external offsets.

The account's dashboard was reported as December 1–31, 2026, but its billing-boundary timezone has not been independently established. For a separately approved short test, a conservative subwindow inside all possible calendar-month time zones can be used together with `FLIGHTAWARE_USAGE_LOOKBACK_HOURS` (up to 48 hours) to query and count earlier usage; this is not a verified timezone and must not enable automatic rollover. The current implementation does not assume one. Set `FLIGHTAWARE_PERIOD_START` and `FLIGHTAWARE_PERIOD_END` as verified ISO timestamps with timezone. Automatic UTC calendar rollover is available only after confirming UTC is the provider account's actual boundary, by setting `FLIGHTAWARE_BILLING_TIMEZONE=UTC` and `FLIGHTAWARE_AUTO_PERIOD_VERIFIED=true`. The next period remains blocked until a fresh usage response is recorded. If UTC is not confirmed, leave these flags unset and update explicit boundaries each period.

### AeroDataBox

Each historical response captures independent request, API-unit and free-plan hard-limit triplets and the response date. The exact documented `x-rate-limit-rapid-free-plans-hard-limit-*` and observed `x-ratelimit-rapid-free-plans-hard-limit-*` forms are accepted as aliases only when complete; conflicting aliases, malformed values, missing data and expired quotas fail closed. Each reset is anchored to the original response date. Authorization expires at the earliest reset, and no quota-only renewal request is made. Provider consumption and all local reservations in a rolling 32-day window are added conservatively, so the same call can be counted twice. Explicit non-negative external request and unit offsets are required; the local configuration now sets both to zero following administrator confirmation.

The authorized BA117 response reported request quota 1,600/1,599, API units 400/398 and the observed hard-limit alias 500,000/499,999. The subscription's 0% display and administrator's confirmation of no other activity support zero external offsets as of that confirmation; reassess them if another client is used. The saved observation now passes read-only revalidation, while the original invalid row and bootstrap reservation remain unchanged. An administrator may explicitly approve the revalidated observation in the usage panel: this appends an audit-linked record retaining the original observation and reset timestamps. It does not enable the provider, change the budget, or refresh expired evidence. Approval is denied if the evidence is no longer current or a newer observation exists.

The 400-unit response supports a 380-unit ceiling with a 20-unit buffer, subject to current plan terms and account-wide usage; the configured ceiling is 380 units. Both providers and scheduled work remain disabled. The BA117 result was not saved. No additional lookup is needed solely to recognize the saved quota evidence; an actual historical search requires separate authorization. The alias interpretation is supported by observed responses, not explicit RapidAPI confirmation, so the provider could change it or clarify its meaning.

An administrator can explicitly approve one needed historical lookup from **Manage access → Flight API usage → Approve one historical quota bootstrap**. The server requires `AERODATABOX_BOOTSTRAP_ALLOWED=true`, `AERODATABOX_ENABLED=true`, approved backfill, a valid key and host, `AUTOMATIC_MONITORING_ENABLED=false`, matching manually confirmed external usage offsets, and an additional explicit approval in the form. A global D1 lock allows a first bootstrap, then blocks another until at least 24 hours have elapsed and a previously verified reset has passed; it also blocks bootstrap while a verified quota remains active. If no reset was verified, an administrator must establish reliable quota evidence before trying again. Each attempt atomically reserves one request and two units before the HTTP call, even on failure. It uses the configured lower limit when present, never exceeds 190 requests/380 units, and never follows pagination. If headers are incomplete, the result can be reviewed but future requests stay paused. After a reset, another administrator-approved **needed flight lookup**, not a quota-only poll, can obtain fresh headers. No scheduled renewal lookup is made.

The administrator completed the authorized BA117 confirmation test. The historical response returned HTTP 200 in 2,045 ms, with request allowance 1,600/1,598 and API units 400/396. The approved original quota observation and both two-unit reservations remain in D1. The temporary test flight and its cache entry were removed after verification; no further provider lookup was made. The saved snapshot contained revised estimates but no confirmed actual times or delays.

### Preparing one real lookup, only after explicit approval

1. Verify the provider plan, live price, licensing and account-wide usage. Stop other applications using the same account/key. Preserve the previous `.dev.vars` values and configure conservative `FLIGHTAWARE_EXTERNAL_REQUESTS`/`FLIGHTAWARE_EXTERNAL_MICROUSD` or `AERODATABOX_EXTERNAL_REQUESTS`/`AERODATABOX_EXTERNAL_UNITS` for usage outside this D1 database. Never clear reservations or shift a period to create allowance.
2. Set `AUTOMATIC_MONITORING_ENABLED=false`. Apply local migrations with `npm run db:local`, then run `npm run build` and `npx wrangler dev --ip localhost --port 8787`. Do not invoke the local scheduled-test endpoint or refresh other flights. In-flight requests cannot be cancelled by a switch.
3. For **FlightAware**, set its API key and licensee email, verified period boundaries, `FLIGHT_PROVIDER=flightaware`, `FLIGHTAWARE_ENABLED=true`, `FLIGHTAWARE_LICENSE_CONFIRMED=true`, `FLIGHTAWARE_PRICE_VERIFIED=true`, `FLIGHTAWARE_SHARED_APPROVED=true`, `FLIGHTAWARE_HISTORY_APPROVED=true`, and `FLIGHTAWARE_RECONCILIATION_ENABLED=true`; leave AeroDataBox disabled. Under Manage access, press **Reconcile FlightAware usage** once; this is a live free request and counts against the 800 request limit. Check the conservative remaining allowance and then search once for the desired current flight. For a strict two-outbound-call local test with previously zero usage and zero reservations, use `FLIGHTAWARE_MONTHLY_REQUEST_LIMIT=2` (one usage call plus one flight lookup). If any usage already exists, set a cap that accounts for the panel's conservative totals and leaves room for at most the one needed lookup; do not exceed 800 or $4. A cache hit may avoid the flight request.
4. For **AeroDataBox**, leave FlightAware disabled and `FLIGHT_PROVIDER=mock`. Set the AeroDataBox key and host, `AERODATABOX_ENABLED=true`, `AERODATABOX_BACKFILL_APPROVED=true`, `AERODATABOX_BOOTSTRAP_ALLOWED=true`, and a verified `AERODATABOX_HISTORY_DAYS` no greater than 365. Set the request and unit ceilings conservatively, accounting for provider-reported and local usage. In the admin bootstrap form, enter a real flight number, its local date more than eight days old and within verified coverage, and the same external offsets configured in `.dev.vars`. Confirm the explicit one-request prompt. The result is cached for the ordinary Add Flight search; missing headers leave the provider paused. Do not issue another request merely to discover reset information.
5. Stop Wrangler. Set both provider-enabled flags and `AERODATABOX_BOOTSTRAP_ALLOWED`/`FLIGHTAWARE_RECONCILIATION_ENABLED` back to false, restore `FLIGHT_PROVIDER=mock` and the previous limits. Keep `AUTOMATIC_MONITORING_ENABLED=false` for testing. Restart only after reviewing these values and check actual usage in the provider portals.

The verified current quota observation expires January 12, 2027 at 14:57 UTC; each quota reset is checked independently. Provider header availability, account-wide usage, bandwidth fees, and price changes must be verified with the actual subscription; a successful mock test does not establish those facts. The app deliberately pauses if it cannot establish safe allowance. FlightAware usage and RapidAPI headers may report after a delay; conservative accounting can substantially reduce the number of usable lookups.

## Features and limitations

Personal flight history supports monthly navigation, search and status filters, a styled interactive world map, airport stamps, statistics and achievements. Dashboard module ordering and visibility are stored per account in D1. Delay Wrapped provides a simplified annual flight report with actual flight and delay totals, the most-delayed airline, outcome and monthly delay-duration charts, year selection and PNG export. Private JSON export includes independently entered actual departure and arrival timestamps; import restores them for new records and skips duplicates without overwriting them. Version 1 files without these optional fields remain supported. Temporary provider snapshots and secrets are excluded. A development-only fictional sample mode does not write to D1. The PWA caches the static shell and offers a simple offline page, but does not make protected records or live maps available offline.

Statistics include delay streaks, distance when airport coordinates are known, airline and airport rankings, and monthly/yearly charts. Dashboard preferences can be reordered, hidden, restored and reset per account. Visual and install behavior should be verified on physical mobile devices. The user interface and backend need further security, accessibility and live-provider validation before production. Map tiles require network access.

## Verification

- `npm run build` builds the client and runs its TypeScript project checks.
- `npm test` runs unit tests; isolated D1 integration tests are skipped unless enabled.
- `DQ_D1_TEST=1 npx vitest run tests/*.integration.test.ts` runs isolated D1 integration tests.
- `npx tsc --ignoreConfig --noEmit --strict --skipLibCheck --target ES2022 --module ESNext --moduleResolution Bundler --types @cloudflare/workers-types worker/index.ts worker/auth.ts worker/provider.ts worker/historical.ts worker/tracking.ts worker/social.ts worker/reconcile.ts` checks the Worker.
- `scripts/test-local-d1.sh` starts a disposable local database and Worker on port 8791 with fake keys and live providers disabled, then runs browser tests. It requires a supported browser and network access to OpenFreeMap and does not change the normal local database. Build first. `DQ_VISUAL_CAPTURE=1` also writes temporary desktop and mobile screenshots.
- `npm run test:e2e` runs the configured Playwright suite; install a supported browser if needed.

No deployment or paid-provider activation is required for these checks.

## Security headers and local backup

All routes pass through the Worker to add CSP, `nosniff`, frame protection, referrer and permissions policies; HSTS is sent only over HTTPS. API responses are `no-store`. The CSP permits inline styles because React, Recharts and MapLibre assign dynamic style properties; scripts remain restricted to the same origin. The worker permits same-origin and blob workers, data/blob images, and OpenFreeMap tile requests. OAuth uses a top-level redirect to Google. Confirm the deployed hostname and policies with real Google OAuth and production traffic before release.

For a consistent **local** D1 backup, use SQLite's online backup API, which accounts for committed WAL changes while the database is running. Set `DQ_BACKUP_SOURCE` to the actual local `.sqlite` D1 file and `DQ_BACKUP_DEST` to a new file in a private durable directory outside the repository. Stop writes if a backup across multiple databases must represent one instant. This does not back up private configuration or a remote D1 database. Do not overwrite an existing backup.

```sh
DQ_BACKUP_SOURCE=/path/to/local.sqlite DQ_BACKUP_DEST=/private/path/delay-queen.sqlite python3 - <<'PY'
import os, pathlib, sqlite3
source = pathlib.Path(os.environ['DQ_BACKUP_SOURCE']).resolve(strict=True)
target = pathlib.Path(os.environ['DQ_BACKUP_DEST']).resolve()
fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
os.close(fd)
try:
    with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as src, sqlite3.connect(target) as dst:
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone() != ('ok',):
            raise RuntimeError('Backup integrity check failed')
except BaseException:
    target.unlink(missing_ok=True)
    raise
print('Local D1 backup created and integrity checked.')
PY
```

Keep backups encrypted or in access-controlled storage, expire or sanitize copies containing temporary provider data within their permitted retention window, periodically restore-test them, and use Cloudflare's documented D1 backup procedures for remote databases. The earlier temporary workspace archive contains credentials and local data; protect it as sensitive and do not commit it.


### Isolated acceptance preview

See [UAT.md](UAT.md). `DQ_UAT_WORKER_PORT=9191 DQ_UAT_LOGIN_PORT=9192 ./scripts/uat.sh` starts a disposable local preview with mock providers and fictional accounts. It does not read the private `.dev.vars`. Migration 0015 stores only independently entered actual times; enter UTC offsets explicitly. Saved historical snapshots remain private and retained; approximate delays contribute to personal statistics and the on-screen recap, but remain excluded from shared history and report-image exports.

The local airline identity mapping and its source, licensing and historical-code limitations are documented in [docs/airline-data.md](docs/airline-data.md). Airline values remain unchanged in stored flight records.
