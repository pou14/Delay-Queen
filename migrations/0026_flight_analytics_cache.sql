-- Derived, replaceable owner-scoped analytics cache; raw records remain authoritative.
CREATE TABLE IF NOT EXISTS flight_analytics_cache (
 owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 input_hash TEXT NOT NULL,
 payload TEXT NOT NULL,
 calculated_at INTEGER NOT NULL
);
