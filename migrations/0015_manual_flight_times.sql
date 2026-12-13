-- Independently entered timestamps; no provider data is copied into this table.
CREATE TABLE flight_manual_times (
  flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
  actual_departure TEXT,
  actual_arrival TEXT
);
