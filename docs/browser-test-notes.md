# Browser test notes

The 2026-12-30 recap refactor was checked with a disposable local D1 database, mock providers, and browser access to external hosts blocked. The production recap suite passed all 63 cases across the mobile, tablet, and desktop projects; the diary and public suites passed all 21 cases. The full unit and isolated D1 integration run passed 465 tests.

The original serial local D1 browser suite did not complete. Its airport-marker case failed while the OpenFreeMap style and tile hosts were blocked, and serial execution skipped the following cases. A separate run with temporary test-harness changes omitted external-map assertions and retained the shared D1 setup and cleanup; 39 cases passed before a month-boundary fixture issue stopped it. The two affected refresh tests were updated to select all flights and subsequently passed on a fresh disposable database. A targeted run also verified later non-map cases; the optional historical preview case was skipped because its fixture was not supplied.

The refresh-feedback toast expiry test passed in one targeted run and timed out on a subsequent run. Its timing instability remains unresolved. The dialog-close selector was made exact after it also matched an achievement notification; the corrected case passed in isolation.

To complete browser verification, rerun `./scripts/test-local-d1.sh` with a disposable local database and access to the map resources needed by the map cases. Investigate any remaining toast timing failure and provide `DQ_PREVIEW_FLIGHT` only when the optional preview fixture is available. These results do not establish physical-device, production OAuth, or live-provider behavior.
