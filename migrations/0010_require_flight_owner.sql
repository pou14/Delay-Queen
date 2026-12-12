CREATE TRIGGER flights_require_owner BEFORE INSERT ON flights WHEN NEW.owner_id IS NULL BEGIN SELECT RAISE(ABORT, 'flight owner required'); END;
