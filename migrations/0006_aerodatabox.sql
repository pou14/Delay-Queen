CREATE TABLE aerodatabox_reservations (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, month TEXT NOT NULL, reserved_units INTEGER NOT NULL, attempted_at INTEGER NOT NULL);
CREATE INDEX aerodatabox_reservations_month ON aerodatabox_reservations(month,attempted_at);
CREATE TABLE aerodatabox_cache_hits (month TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);
-- Shared provider-derived historical data is temporary under standard retention terms.
CREATE TABLE historical_provider_snapshots (flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE, payload TEXT NOT NULL, received_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX historical_snapshots_expiry ON historical_provider_snapshots(expires_at);
CREATE TABLE provider_controls (provider TEXT PRIMARY KEY CHECK(provider IN ('flightaware','aerodatabox')), disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)));
CREATE UNIQUE INDEX historical_provider_instance ON historical_provider_snapshots(json_extract(payload,'$.number'),json_extract(payload,'$.date'),json_extract(payload,'$.origin'),json_extract(payload,'$.destination'),COALESCE(json_extract(payload,'$.scheduled_departure'),''));
