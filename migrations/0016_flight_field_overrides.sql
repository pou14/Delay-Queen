-- Capture existing effective fields as unknown-provenance legacy values. This is
-- additive: no flight, provider snapshot, account, session or quota row is changed.
CREATE TABLE flight_field_overrides (
  flight_id TEXT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK(field IN ('airline','origin','destination','operational','departure_delay','arrival_delay','actual_departure','actual_arrival')),
  kind TEXT NOT NULL CHECK(kind IN ('legacy','manual','cleared')),
  value_json TEXT NOT NULL CHECK(json_valid(value_json)),
  CHECK(kind<>'cleared' OR json_type(value_json)='null'),
  CHECK(kind<>'manual' OR json_type(value_json)<>'null'),
  CHECK((field IN ('departure_delay','arrival_delay') AND json_type(value_json) IN ('integer','null')) OR
        (field NOT IN ('departure_delay','arrival_delay') AND json_type(value_json) IN ('text','null'))),
  PRIMARY KEY(flight_id,field)
);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'airline','legacy',json_quote(airline) FROM flights WHERE (airline<>'') OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'origin','legacy',json_quote(origin) FROM flights WHERE (origin<>'') OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'destination','legacy',json_quote(destination) FROM flights WHERE (destination<>'') OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'operational','legacy',json_quote(operational) FROM flights WHERE (operational<>'unknown') OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'departure_delay','legacy',json_quote(departure_delay) FROM flights WHERE (departure_delay IS NOT NULL) OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT id,'arrival_delay','legacy',json_quote(arrival_delay) FROM flights WHERE (arrival_delay IS NOT NULL) OR NOT EXISTS (SELECT 1 FROM historical_provider_snapshots h WHERE h.flight_id=flights.id AND h.expires_at>unixepoch()*1000);
-- Active temporary historical snapshots previously filled missing fields at read time.
-- Do not freeze those empty base fields or copy their temporary contents.
-- This existing table contains only independently provided actual times.
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json)
SELECT flight_id,'actual_departure','manual',json_quote(actual_departure)
FROM flight_manual_times WHERE actual_departure IS NOT NULL;
INSERT INTO flight_field_overrides (flight_id,field,kind,value_json)
SELECT flight_id,'actual_arrival','manual',json_quote(actual_arrival)
FROM flight_manual_times WHERE actual_arrival IS NOT NULL;
