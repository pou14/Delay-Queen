-- Provider material is separate from the shared, manually entered flight records.
CREATE TABLE provider_cache (cache_key TEXT PRIMARY KEY, owner_id TEXT NOT NULL, payload TEXT NOT NULL, received_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX provider_cache_expiry ON provider_cache(expires_at);
CREATE TABLE provider_locks (cache_key TEXT PRIMARY KEY, claim TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE api_reservations (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, month TEXT NOT NULL, reserved_microusd INTEGER NOT NULL, reserved_result_sets INTEGER NOT NULL, attempted_at INTEGER NOT NULL);
CREATE INDEX api_reservations_month ON api_reservations(month,attempted_at);
CREATE TABLE api_cache_hits (month TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE tracking_jobs (flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE, owner_id TEXT NOT NULL REFERENCES users(id), provider TEXT NOT NULL, instance_id TEXT, instance_expires_at INTEGER, next_check_at INTEGER, last_checked_at INTEGER, last_attempt_at INTEGER, claim TEXT, claim_until INTEGER, failures INTEGER NOT NULL DEFAULT 0, monitoring_state TEXT NOT NULL DEFAULT 'awaiting', snapshot TEXT, snapshot_expires_at INTEGER);
CREATE INDEX tracking_due ON tracking_jobs(next_check_at,claim_until);
-- A FlightAware identifier can also cover diversion legs; treat it as one monitored instance.
CREATE UNIQUE INDEX tracking_provider_instance ON tracking_jobs(owner_id,instance_id) WHERE instance_id IS NOT NULL;
