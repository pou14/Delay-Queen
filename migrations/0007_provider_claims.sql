-- Prevent duplicate monitored instances across members without changing existing flights.
CREATE TABLE provider_instance_claims (instance_id TEXT PRIMARY KEY, flight_id TEXT NOT NULL UNIQUE REFERENCES flights(id) ON DELETE CASCADE);
INSERT OR IGNORE INTO provider_instance_claims SELECT instance_id,flight_id FROM tracking_jobs WHERE provider='flightaware' AND instance_id IS NOT NULL ORDER BY flight_id;
