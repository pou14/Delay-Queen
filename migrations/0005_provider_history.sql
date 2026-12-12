-- Durable provenance only; provider response payloads remain separately expiring.
CREATE TABLE flight_provenance (flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE, source TEXT NOT NULL CHECK(source IN ('flightaware')), recorded_at INTEGER NOT NULL);
