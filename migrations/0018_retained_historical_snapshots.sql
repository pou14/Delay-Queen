-- Saved historical provider snapshots no longer expire. Keep the legacy column
-- nullable for compatibility and preserve every currently stored snapshot.
ALTER TABLE historical_provider_snapshots RENAME TO historical_provider_snapshots_old;
CREATE TABLE historical_provider_snapshots (
  flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  expires_at INTEGER
);
INSERT INTO historical_provider_snapshots (flight_id,payload,received_at,expires_at)
 SELECT flight_id,payload,received_at,NULL FROM historical_provider_snapshots_old;
DROP TABLE historical_provider_snapshots_old;
