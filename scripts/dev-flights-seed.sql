WITH target AS (
  SELECT CASE WHEN COUNT(*) = 1 THEN MAX(id) END AS owner_id
  FROM users
  WHERE lower(email) = {{SEED_EMAIL_SQL}}
),
records(id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay) AS (
  VALUES
    ('d0e10000-0000-4000-8000-000000000001','BR052','2025-08-03','EVA Air','TPE','IAH','landed',240,210),
    ('d0e10000-0000-4000-8000-000000000002','BR026','2025-08-04','EVA Air','TPE','SFO','landed',190,165),
    ('d0e10000-0000-4000-8000-000000000003','AA128','2025-08-06','American Airlines','IAH','DFW','landed',35,12),
    ('d0e10000-0000-4000-8000-000000000004','JL096','2025-08-08','Japan Airlines','TPE','HND','landed',420,395),
    ('d0e10000-0000-4000-8000-000000000005','NH852','2025-08-09','All Nippon Airways','HND','ICN','landed',80,46),
    ('d0e10000-0000-4000-8000-000000000006','KE692','2025-08-10','Korean Air','ICN','SIN','landed',15,0),
    ('d0e10000-0000-4000-8000-000000000007','SQ877','2025-08-13','Singapore Airlines','SIN','TPE','landed',0,0),
    ('d0e10000-0000-4000-8000-000000000008','AA130','2025-08-15','American Airlines','DFW','JFK','cancelled',NULL,NULL),
    ('d0e10000-0000-4000-8000-000000000009','UA139','2025-08-17','United Airlines','LAX','SFO','landed',8,0),
    ('d0e10000-0000-4000-8000-000000000010','CI006','2025-08-19','China Airlines','TPE','LAX','landed',445,390),
    ('d0e10000-0000-4000-8000-000000000011','BR066','2025-08-22','EVA Air','TPE','NRT','landed',NULL,NULL),
    ('d0e10000-0000-4000-8000-000000000012','AA229','2025-08-28','American Airlines','JFK','DFW','landed',25,5),
    ('d0e10000-0000-4000-8000-000000000013','CI150','2024-12-22','China Airlines','TPE','HND','landed',110,75),
    ('d0e10000-0000-4000-8000-000000000014','AA729','2026-02-14','American Airlines','IAH','DFW','landed',45,20),
    ('d0e10000-0000-4000-8000-000000000015','JL014','2026-08-03','Japan Airlines','TPE','HND','landed',0,0),
    ('d0e10000-0000-4000-8000-000000000016','BR052','2027-01-20','EVA Air','TPE','IAH','scheduled',NULL,NULL),
    ('d0e10000-0000-4000-8000-000000000017','AA140','2027-01-25','American Airlines','IAH','DFW','scheduled',NULL,NULL),
    ('d0e10000-0000-4000-8000-000000000018','UA088','2027-02-11','United Airlines','SFO','JFK','unknown',NULL,NULL)
)
INSERT OR IGNORE INTO flights (
  id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,
  notes,created_at,updated_at,owner_id,development_seed
)
SELECT
  records.id,records.number,records.date,records.airline,records.origin,records.destination,
  records.operational,records.departure_delay,records.arrival_delay,
  '虛構開發資料，非真實旅程。','2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z',
  target.owner_id,'poyi-v5-fictional-2026'
FROM target CROSS JOIN records;

SELECT COUNT(*) AS seeded_flight_count
FROM flights
WHERE development_seed = 'poyi-v5-fictional-2026';
