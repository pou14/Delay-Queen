-- Store only a departure-delay scalar and its estimate flag, not an API payload or actual time.
CREATE TABLE flightaware_departure_estimates (
  flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL CHECK(minutes BETWEEN 0 AND 100000),
  estimated INTEGER NOT NULL CHECK(estimated IN (0,1))
);
CREATE TRIGGER clear_departure_estimate_on_identity_change
AFTER UPDATE OF number,date ON flights
WHEN OLD.number<>NEW.number OR OLD.date<>NEW.date
BEGIN
 DELETE FROM flightaware_departure_estimates WHERE flight_id=NEW.id;
END;
