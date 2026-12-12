DELETE FROM flights
WHERE development_seed = 'poyi-v5-fictional-2026'
  AND owner_id IN (
    SELECT id FROM users WHERE lower(email) = {{SEED_EMAIL_SQL}}
  );

SELECT changes() AS deleted_flight_count;
