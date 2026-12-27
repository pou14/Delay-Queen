CREATE TABLE flightaware_history (
 flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 received_at INTEGER NOT NULL
);
