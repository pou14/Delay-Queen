CREATE TABLE monitoring_events (
 id TEXT PRIMARY KEY,
 flight_id TEXT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
 attempted_at INTEGER NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('manual','automatic')),
 outcome TEXT NOT NULL,
 next_check_at INTEGER,
 state TEXT NOT NULL,
 failures INTEGER NOT NULL
);
CREATE INDEX monitoring_events_flight_time ON monitoring_events(flight_id,attempted_at DESC);
CREATE INDEX monitoring_events_expiry ON monitoring_events(attempted_at);
