-- Shared legacy records stay unassigned until an administrator explicitly assigns them.
ALTER TABLE flights ADD COLUMN owner_id TEXT REFERENCES users(id);
CREATE INDEX flights_owner_date ON flights(owner_id,date);
CREATE UNIQUE INDEX flights_owner_route ON flights(owner_id,number,date,origin,destination) WHERE owner_id IS NOT NULL AND origin<>'' AND destination<>'';
DROP INDEX historical_provider_instance;
ALTER TABLE provider_instance_claims RENAME TO legacy_provider_instance_claims;
CREATE TABLE provider_instance_claims (owner_id TEXT NOT NULL REFERENCES users(id), instance_id TEXT NOT NULL, flight_id TEXT NOT NULL UNIQUE REFERENCES flights(id) ON DELETE CASCADE, PRIMARY KEY(owner_id,instance_id));
INSERT OR IGNORE INTO provider_instance_claims SELECT j.owner_id,c.instance_id,c.flight_id FROM legacy_provider_instance_claims c JOIN tracking_jobs j ON j.flight_id=c.flight_id;
DROP TABLE legacy_provider_instance_claims;
CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, display_name TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', leaderboard INTEGER NOT NULL DEFAULT 0, share_history INTEGER NOT NULL DEFAULT 0, share_map INTEGER NOT NULL DEFAULT 0, share_achievements INTEGER NOT NULL DEFAULT 0, share_wrapped INTEGER NOT NULL DEFAULT 0);
CREATE TABLE historical_instance_claims (owner_id TEXT NOT NULL REFERENCES users(id), instance_key TEXT NOT NULL, flight_id TEXT NOT NULL UNIQUE REFERENCES flights(id) ON DELETE CASCADE, PRIMARY KEY(owner_id,instance_key));
